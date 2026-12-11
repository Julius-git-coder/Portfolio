<?php

namespace App\Http\Controllers\Api\V1;

use App\Http\Controllers\Controller;
use App\Jobs\ProcessCareerAgentPreparationRun;
use App\Models\CareerAgentAuditEvent;
use App\Models\CareerAgentControl;
use App\Models\CareerAgentJob;
use App\Models\CareerAgentPolicy;
use App\Models\CareerAgentPreparationRun;
use App\Models\CareerAgentProfileFact;
use App\Models\CareerAgentProfileSkill;
use App\Services\CareerAgent\CareerAgentPreparationFingerprint;
use App\Services\CareerAgent\CareerAgentPreparationRunPresenter;
use App\Services\CareerAgent\CareerAgentPreparationWorkerClient;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Validation\Rule;

class CareerAgentPreparationController extends Controller
{
    public function store(
        Request $request,
        CareerAgentJob $job,
        CareerAgentPreparationWorkerClient $worker,
        CareerAgentPreparationFingerprint $profileFingerprint,
        CareerAgentPreparationRunPresenter $presenter,
    ): JsonResponse {
        if (! $worker->isConfigured()) {
            return response()->json([
                'message' => 'The AI worker is not configured for this environment.',
            ], 503);
        }

        $creation = DB::transaction(function () use ($job, $request): array {
            $job = CareerAgentJob::query()
                ->with('source')
                ->lockForUpdate()
                ->findOrFail($job->id);
            if ($job->source === null || ! $job->source->is_enabled) {
                abort(409, 'This job source is disabled.');
            }
            if (trim($job->content_text ?? '') === '') {
                abort(422, 'This job listing has no description to prepare against.');
            }
            if (mb_strlen($job->content_text ?? '', 'UTF-8') > 40_000) {
                abort(422, 'This job description is too long for AI preparation.');
            }

            $control = CareerAgentControl::query()->lockForUpdate()->findOrFail(1);
            if ($control->is_paused || $control->emergency_stop) {
                abort(409, 'Career-agent processing is paused or the emergency stop is active.');
            }

            $existingRun = CareerAgentPreparationRun::query()
                ->where('job_id', $job->id)
                ->whereIn('status', [
                    CareerAgentPreparationRun::STATUS_QUEUED,
                    CareerAgentPreparationRun::STATUS_PROCESSING,
                ])
                ->where('expires_at', '>', now())
                ->latest('id')
                ->first();
            if ($existingRun !== null) {
                return ['run' => $existingRun, 'should_dispatch' => false];
            }

            $facts = CareerAgentProfileFact::query()
                ->where('is_verified', true)
                ->orderBy('id')
                ->get();
            $skills = CareerAgentProfileSkill::query()
                ->where('is_verified', true)
                ->orderBy('id')
                ->get();
            if ($facts->isEmpty() && $skills->isEmpty()) {
                abort(422, 'Add at least one manually verified profile fact or skill before AI preparation.');
            }
            if ($facts->count() > 100 || $skills->count() > 200) {
                abort(422, 'The verified profile is too large for one preparation run.');
            }

            $policyVersion = CareerAgentPolicy::query()
                ->where('is_active', true)
                ->orderByDesc('version')
                ->value('version');
            $run = CareerAgentPreparationRun::query()->create([
                'job_id' => $job->id,
                'requested_by' => $request->user()->id,
                'status' => CareerAgentPreparationRun::STATUS_QUEUED,
                'profile_fact_ids' => $facts->modelKeys(),
                'profile_skill_ids' => $skills->modelKeys(),
                'expires_at' => now()->addDays((int) config('career_agent.preparation.retention_days', 30)),
            ]);

            CareerAgentAuditEvent::query()->create([
                'event_type' => 'agent_preparation_requested',
                'actor_user_id' => $request->user()->id,
                'policy_version' => $policyVersion,
                'new_state' => [
                    'run_id' => $run->id,
                    'job_id' => $job->id,
                    'fact_count' => $facts->count(),
                    'skill_count' => $skills->count(),
                ],
            ]);

            return ['run' => $run, 'should_dispatch' => true];
        });

        /** @var CareerAgentPreparationRun $run */
        $run = $creation['run'];
        if ($creation['should_dispatch']) {
            ProcessCareerAgentPreparationRun::dispatch($run->id)
                ->onQueue('career-agent')
                ->afterCommit();
        }

        $run->refresh()->load('job');

        return response()->json([
            'run' => $presenter->present($run, $profileFingerprint->currentProfile()),
        ], 202)->header('Cache-Control', 'no-store, private');
    }

    public function show(
        CareerAgentPreparationRun $preparationRun,
        CareerAgentPreparationFingerprint $profileFingerprint,
        CareerAgentPreparationRunPresenter $presenter,
    ): JsonResponse {
        abort_if($preparationRun->expires_at->isPast(), 410, 'This preparation has expired.');
        $preparationRun->load('job');

        return response()->json([
            'run' => $presenter->present($preparationRun, $profileFingerprint->currentProfile()),
        ])->header('Cache-Control', 'no-store, private');
    }

    public function review(
        Request $request,
        CareerAgentPreparationRun $preparationRun,
        CareerAgentPreparationFingerprint $profileFingerprint,
        CareerAgentPreparationRunPresenter $presenter,
    ): JsonResponse {
        $validated = $request->validate([
            'review_status' => ['required', 'string', Rule::in(['accepted', 'rejected'])],
        ]);

        $run = DB::transaction(function () use (
            $preparationRun,
            $presenter,
            $profileFingerprint,
            $request,
            $validated,
        ): CareerAgentPreparationRun {
            $run = CareerAgentPreparationRun::query()
                ->with('job')
                ->lockForUpdate()
                ->findOrFail($preparationRun->id);
            if ($run->expires_at->isPast()) {
                abort(410, 'This preparation has expired.');
            }
            if ($run->status !== CareerAgentPreparationRun::STATUS_COMPLETED || $run->review_status !== 'pending') {
                abort(409, 'Only a completed, unreviewed preparation can be reviewed.');
            }

            $presented = $presenter->present($run, $profileFingerprint->currentProfile());
            if ($validated['review_status'] === 'accepted' && $presented['is_stale']) {
                abort(409, 'This preparation is out of date. Generate a fresh draft before accepting it.');
            }

            $run->update([
                'review_status' => $validated['review_status'],
                'reviewed_by' => $request->user()->id,
                'reviewed_at' => now(),
            ]);

            CareerAgentAuditEvent::query()->create([
                'event_type' => 'agent_preparation_reviewed',
                'actor_user_id' => $request->user()->id,
                'new_state' => [
                    'run_id' => $run->id,
                    'job_id' => $run->job_id,
                    'review_status' => $validated['review_status'],
                    'is_stale' => $presented['is_stale'],
                ],
            ]);

            return $run->refresh()->load('job');
        });

        return response()->json([
            'run' => $presenter->present($run, $profileFingerprint->currentProfile()),
        ])->header('Cache-Control', 'no-store, private');
    }
}
