<?php

namespace App\Http\Controllers\Api\V1;

use App\Http\Controllers\Controller;
use App\Models\CareerAgentAuditEvent;
use App\Models\CareerAgentJob;
use App\Models\CareerAgentJobEvaluation;
use App\Models\CareerAgentPolicy;
use App\Models\CareerAgentProfileSkill;
use App\Services\CareerAgent\CareerAgentEvaluationPresenter;
use App\Services\CareerAgent\CareerAgentJobFingerprint;
use App\Services\CareerAgent\ExplainableJobMatchEvaluator;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;

class CareerAgentMatchController extends Controller
{
    public function evaluate(
        Request $request,
        CareerAgentJob $job,
        ExplainableJobMatchEvaluator $evaluator,
        CareerAgentEvaluationPresenter $presenter,
        CareerAgentJobFingerprint $fingerprint,
    ): JsonResponse {
        $evaluation = DB::transaction(function () use ($request, $job, $evaluator, $fingerprint): CareerAgentJobEvaluation {
            $job = CareerAgentJob::query()->whereKey($job->id)->lockForUpdate()->firstOrFail();
            $policy = CareerAgentPolicy::query()
                ->where('is_active', true)
                ->orderByDesc('version')
                ->lockForUpdate()
                ->firstOrFail();
            $verifiedSkills = CareerAgentProfileSkill::query()
                ->where('is_verified', true)
                ->orderBy('id')
                ->lockForUpdate()
                ->get()
                ->unique(fn (CareerAgentProfileSkill $fact): string => mb_strtolower(trim($fact->skill), 'UTF-8'))
                ->values();
            $decision = $evaluator->evaluate($job, $verifiedSkills, $policy->minimum_match_score);

            $evaluation = CareerAgentJobEvaluation::query()->create([
                'job_id' => $job->id,
                'score' => $decision->score,
                'minimum_match_score' => $policy->minimum_match_score,
                'policy_version' => $policy->version,
                'job_fingerprint' => $fingerprint->for($job),
                'profile_skills_snapshot' => $verifiedSkills->pluck('skill')->all(),
                'matched_evidence' => $decision->matchedEvidence,
                'missing_skills' => $decision->missingSkills,
                'outcome' => $decision->outcome,
                'submission_state' => 'dry_run_only',
                'created_by' => $request->user()->id,
                'evaluated_at' => now(),
            ]);

            CareerAgentAuditEvent::query()->create([
                'event_type' => 'job_dry_run_evaluated',
                'actor_user_id' => $request->user()->id,
                'policy_version' => $policy->version,
                'new_state' => [
                    'job_id' => $job->id,
                    'evaluation_id' => $evaluation->id,
                    'score' => $decision->score,
                    'outcome' => $decision->outcome,
                    'submission_state' => 'dry_run_only',
                ],
            ]);

            return $evaluation;
        });

        return response()->json([
            'evaluation' => $presenter->present($evaluation),
            'submission_blockers' => [
                'Employer verification is not implemented.',
                'Application-submission permission has not been verified.',
                'No application adapter is connected.',
            ],
        ])->header('Cache-Control', 'no-store, private');
    }
}
