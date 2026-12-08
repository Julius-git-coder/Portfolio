<?php

namespace App\Http\Controllers\Api\V1;

use App\Http\Controllers\Controller;
use App\Models\CareerAgentAuditEvent;
use App\Models\CareerAgentJob;
use App\Models\CareerAgentPolicy;
use App\Models\CareerAgentProfileSkill;
use App\Models\CareerAgentSource;
use App\Services\CareerAgent\CareerAgentEvaluationPresenter;
use App\Services\CareerAgent\CareerAgentJobFingerprint;
use App\Services\CareerAgent\GreenhouseConnectorException;
use App\Services\CareerAgent\GreenhouseJobBoardConnector;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Validation\Rule;

class CareerAgentSourceController extends Controller
{
    public function index(): JsonResponse
    {
        return response()->json([
            'sources' => CareerAgentSource::query()
                ->withCount('jobs')
                ->latest('id')
                ->get()
                ->map(fn (CareerAgentSource $source): array => $this->sourceData($source))
                ->values(),
        ])->header('Cache-Control', 'no-store, private');
    }

    public function store(Request $request): JsonResponse
    {
        $validated = $request->validate([
            'company_name' => ['required', 'string', 'max:160'],
            'board_token' => ['required', 'string', 'max:120', 'regex:/\A[a-zA-Z0-9_-]+\z/', 'unique:career_agent_sources,board_token'],
            'permission_notes' => ['nullable', 'string', 'max:2000'],
        ]);

        $source = DB::transaction(function () use ($validated, $request): CareerAgentSource {
            $source = CareerAgentSource::query()->create([
                ...$validated,
                'provider' => 'greenhouse',
            ]);

            CareerAgentAuditEvent::query()->create([
                'event_type' => 'job_source_added',
                'actor_user_id' => $request->user()->id,
                'new_state' => $this->sourceData($source),
            ]);

            return $source;
        });

        return response()->json(['source' => $this->sourceData($source)], 201)
            ->header('Cache-Control', 'no-store, private');
    }

    public function update(Request $request, CareerAgentSource $source): JsonResponse
    {
        $validated = $request->validate([
            'is_enabled' => ['required', 'boolean'],
            'permission_notes' => ['nullable', 'string', 'max:2000'],
        ]);

        $previousState = $this->sourceData($source);
        $source->update($validated);

        CareerAgentAuditEvent::query()->create([
            'event_type' => 'job_source_updated',
            'actor_user_id' => $request->user()->id,
            'previous_state' => $previousState,
            'new_state' => $this->sourceData($source->refresh()),
        ]);

        return response()->json(['source' => $this->sourceData($source)])
            ->header('Cache-Control', 'no-store, private');
    }

    public function sync(
        Request $request,
        CareerAgentSource $source,
        GreenhouseJobBoardConnector $connector,
    ): JsonResponse {
        if (! $source->is_enabled) {
            return response()->json(['message' => 'This job source is disabled.'], 409);
        }

        try {
            $result = $connector->sync($source);
        } catch (GreenhouseConnectorException $exception) {
            if ($exception->reason === 'source_disabled') {
                return response()->json(['message' => 'This job source was disabled before synchronization completed.'], 409);
            }

            $source->update([
                'health_status' => 'error',
                'last_sync_error' => $exception->reason,
            ]);

            CareerAgentAuditEvent::query()->create([
                'event_type' => 'job_source_sync_failed',
                'actor_user_id' => $request->user()->id,
                'new_state' => [
                    'source_id' => $source->id,
                    'provider' => $source->provider,
                    'reason' => $exception->reason,
                ],
            ]);

            return response()->json([
                'message' => 'The Greenhouse board could not be synchronized. Check the board token and try again later.',
                'reason' => $exception->reason,
            ], 502);
        }

        $source->update([
            'health_status' => 'healthy',
            'last_synced_at' => now(),
            'last_sync_error' => null,
        ]);

        CareerAgentAuditEvent::query()->create([
            'event_type' => 'job_source_synced',
            'actor_user_id' => $request->user()->id,
            'new_state' => [
                'source_id' => $source->id,
                'provider' => $source->provider,
                ...$result,
            ],
        ]);

        return response()->json([
            'source' => $this->sourceData($source->refresh()->loadCount('jobs')),
            'result' => $result,
        ])->header('Cache-Control', 'no-store, private');
    }

    public function jobs(
        Request $request,
        CareerAgentEvaluationPresenter $presenter,
        CareerAgentJobFingerprint $fingerprint,
    ): JsonResponse {
        $validated = $request->validate([
            'source_id' => ['sometimes', 'integer', Rule::exists('career_agent_sources', 'id')],
        ]);

        $query = CareerAgentJob::query()
            ->with(['source:id,company_name,provider', 'latestEvaluation'])
            ->latest('synced_at');

        if (isset($validated['source_id'])) {
            $query->where('source_id', $validated['source_id']);
        }

        $paginator = $query->paginate(20);
        $activePolicy = CareerAgentPolicy::query()->where('is_active', true)->orderByDesc('version')->firstOrFail();
        $currentProfileSkills = CareerAgentProfileSkill::query()
            ->where('is_verified', true)
            ->orderBy('id')
            ->get()
            ->unique(fn (CareerAgentProfileSkill $fact): string => mb_strtolower(trim($fact->skill), 'UTF-8'))
            ->values()
            ->pluck('skill')
            ->all();

        $jobs = $paginator->through(function (CareerAgentJob $job) use (
            $presenter,
            $fingerprint,
            $activePolicy,
            $currentProfileSkills,
        ): array {
            $evaluation = $job->latestEvaluation;
            $evaluationData = $evaluation === null ? null : $presenter->present($evaluation);
            if ($evaluationData !== null) {
                $evaluationData['is_stale'] = $evaluation->minimum_match_score !== $activePolicy->minimum_match_score
                    || $evaluation->profile_skills_snapshot !== $currentProfileSkills
                    || ! hash_equals($evaluation->job_fingerprint, $fingerprint->for($job));
            }

            return [
                'id' => $job->id,
                'provider_job_id' => $job->provider_job_id,
                'company_name' => $job->source->company_name,
                'title' => $job->title,
                'location' => $job->location,
                'absolute_url' => $job->absolute_url,
                'content_text' => $job->content_text,
                'departments' => $job->departments,
                'offices' => $job->offices,
                'external_updated_at' => $job->external_updated_at,
                'synced_at' => $job->synced_at,
                'evaluation' => $evaluationData,
            ];
        });

        return response()->json($jobs)->header('Cache-Control', 'no-store, private');
    }

    private function sourceData(CareerAgentSource $source): array
    {
        return [
            'id' => $source->id,
            'provider' => $source->provider,
            'company_name' => $source->company_name,
            'permission_notes' => $source->permission_notes,
            'is_enabled' => $source->is_enabled,
            'health_status' => $source->health_status,
            'last_synced_at' => $source->last_synced_at,
            'last_sync_error' => $source->last_sync_error,
            'jobs_count' => $source->jobs_count ?? $source->jobs()->count(),
            'created_at' => $source->created_at,
        ];
    }
}
