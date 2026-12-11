<?php

namespace App\Services\CareerAgent;

use App\Models\CareerAgentAuditEvent;
use App\Models\CareerAgentControl;
use App\Models\CareerAgentJob;
use App\Models\CareerAgentPreparationRun;
use App\Models\CareerAgentProfileFact;
use App\Models\CareerAgentProfileSkill;
use Illuminate\Http\Client\ConnectionException;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Validator;
use Illuminate\Validation\Rule;

class CareerAgentPreparationService
{
    public function __construct(
        private readonly CareerAgentPreparationWorkerClient $worker,
        private readonly CareerAgentJobFingerprint $jobFingerprint,
        private readonly CareerAgentPreparationFingerprint $profileFingerprint,
        private readonly CareerAgentInputSanitizer $inputSanitizer,
        private readonly CareerAgentRequirementCoverageCalculator $requirementCoverage,
    ) {}

    public function process(int $runId): void
    {
        $payload = $this->beginRun($runId);
        if ($payload === null) {
            return;
        }

        try {
            $response = $this->worker->prepare($payload);
        } catch (ConnectionException) {
            $this->fail($runId, 'worker_unavailable');

            return;
        } catch (\InvalidArgumentException) {
            $this->fail($runId, 'worker_not_configured');

            return;
        }

        if (! $response->successful()) {
            $errorCode = match (true) {
                in_array($response->status(), [401, 403], true) => 'worker_auth_failed',
                $response->status() === 503 && $response->json('error') === 'model_not_configured' => 'model_not_configured',
                $response->status() === 503 && $response->json('error') === 'worker_not_configured' => 'worker_not_configured',
                $response->status() === 502 && $response->json('error') === 'invalid_model_output' => 'invalid_model_output',
                $response->status() === 502 && $response->json('error') === 'model_schema_validation_failed' => 'model_schema_validation_failed',
                $response->status() === 502 && $response->json('error') === 'model_rate_limited' => 'model_rate_limited',
                $response->status() === 502 && $response->json('error') === 'model_auth_failed' => 'model_auth_failed',
                $response->status() === 502 && $response->json('error') === 'model_request_rejected' => 'model_request_rejected',
                default => 'model_unavailable',
            };
            $this->fail($runId, $errorCode);

            return;
        }

        $model = $response->json('model');
        $result = $response->json('result');
        if (
            ! is_string($model)
            || trim($model) === ''
            || mb_strlen($model, 'UTF-8') > 120
            || ! is_array($result)
            || ! $this->isValidResult($result, $payload)
        ) {
            $this->fail($runId, 'invalid_model_output');

            return;
        }
        $result['requirement_assessment'] = $this->requirementCoverage->calculate($result['requirements']);

        DB::transaction(function () use ($model, $result, $runId): void {
            $run = CareerAgentPreparationRun::query()->lockForUpdate()->find($runId);
            if ($run === null || $run->status !== CareerAgentPreparationRun::STATUS_PROCESSING) {
                return;
            }

            $run->update([
                'status' => CareerAgentPreparationRun::STATUS_COMPLETED,
                'model' => $model,
                'result' => $result,
                'review_status' => 'pending',
                'error_code' => null,
            ]);

            CareerAgentAuditEvent::query()->create([
                'event_type' => 'agent_preparation_completed',
                'actor_user_id' => null,
                'new_state' => [
                    'run_id' => $run->id,
                    'job_id' => $run->job_id,
                    'model' => $model,
                    'fact_count' => count($run->profile_fact_ids ?? []),
                    'skill_count' => count($run->profile_skill_ids ?? []),
                ],
            ]);
        });
    }

    private function beginRun(int $runId): ?array
    {
        return DB::transaction(function () use ($runId): ?array {
            $run = CareerAgentPreparationRun::query()->lockForUpdate()->find($runId);
            if ($run === null || $run->status !== CareerAgentPreparationRun::STATUS_QUEUED) {
                return null;
            }
            if ($run->expires_at->isPast()) {
                $this->markFailed($run, 'preparation_expired');

                return null;
            }

            $control = CareerAgentControl::query()->lockForUpdate()->findOrFail(1);
            if ($control->is_paused || $control->emergency_stop) {
                $this->markFailed($run, 'agent_paused');

                return null;
            }

            $job = CareerAgentJob::query()->with('source')->lockForUpdate()->find($run->job_id);
            if ($job === null || $job->source === null) {
                $this->markFailed($run, 'job_unavailable');

                return null;
            }
            if (! $job->source->is_enabled) {
                $this->markFailed($run, 'source_disabled');

                return null;
            }

            $facts = CareerAgentProfileFact::query()
                ->whereIn('id', $run->profile_fact_ids ?? [])
                ->where('is_verified', true)
                ->orderBy('id')
                ->get();
            $skills = CareerAgentProfileSkill::query()
                ->whereIn('id', $run->profile_skill_ids ?? [])
                ->where('is_verified', true)
                ->orderBy('id')
                ->get();
            if ($facts->isEmpty() && $skills->isEmpty()) {
                $this->markFailed($run, 'profile_evidence_changed');

                return null;
            }

            $run->update([
                'status' => CareerAgentPreparationRun::STATUS_PROCESSING,
                'profile_fact_ids' => $facts->modelKeys(),
                'profile_skill_ids' => $skills->modelKeys(),
                'job_fingerprint' => $this->jobFingerprint->for($job),
                'profile_fingerprint' => $this->profileFingerprint->profile($facts, $skills),
            ]);

            return [
                'run_id' => $run->id,
                'job' => [
                    'id' => $job->id,
                    'title' => $this->inputSanitizer->redactContactDetails($job->title),
                    'company_name' => $this->inputSanitizer->redactContactDetails($job->source->company_name),
                    'location' => $job->location === null
                        ? null
                        : $this->inputSanitizer->redactContactDetails($job->location),
                    'public_url' => $job->absolute_url,
                    'description' => $this->inputSanitizer->redactContactDetails($job->content_text),
                ],
                'verified_profile' => [
                    'facts' => $facts->map(fn (CareerAgentProfileFact $fact): array => [
                        'id' => $fact->id,
                        'type' => $fact->fact_type,
                        'text' => $this->inputSanitizer->redactContactDetails($fact->fact),
                    ])->values()->all(),
                    'skills' => $skills->map(fn (CareerAgentProfileSkill $skill): array => [
                        'id' => $skill->id,
                        'name' => $this->inputSanitizer->redactContactDetails($skill->skill),
                    ])->values()->all(),
                ],
            ];
        });
    }

    private function isValidResult(array $result, array $payload): bool
    {
        $validator = Validator::make($result, [
            'job_summary' => ['required', 'string', 'max:1200'],
            'fit_points' => ['required', 'array', 'min:1', 'max:8'],
            'fit_points.*' => ['required', 'array:analysis,fact_ids,skill_ids'],
            'fit_points.*.analysis' => ['required', 'string', 'max:1000'],
            'fit_points.*.fact_ids' => ['present', 'array', 'max:50'],
            'fit_points.*.fact_ids.*' => ['integer', 'min:1'],
            'fit_points.*.skill_ids' => ['present', 'array', 'max:50'],
            'fit_points.*.skill_ids.*' => ['integer', 'min:1'],
            'draft_paragraphs' => ['required', 'array', 'min:2', 'max:6'],
            'draft_paragraphs.*' => ['required', 'array:text,fact_ids,skill_ids'],
            'draft_paragraphs.*.text' => ['required', 'string', 'max:1800'],
            'draft_paragraphs.*.fact_ids' => ['present', 'array', 'max:50'],
            'draft_paragraphs.*.fact_ids.*' => ['integer', 'min:1'],
            'draft_paragraphs.*.skill_ids' => ['present', 'array', 'max:50'],
            'draft_paragraphs.*.skill_ids.*' => ['integer', 'min:1'],
            'questions_for_admin' => ['present', 'array', 'max:8'],
            'questions_for_admin.*' => ['string', 'max:500'],
            'requirements' => ['required', 'array', 'max:20'],
            'requirements.*' => ['required', 'array:requirement,priority,evidence_quote,assessment,fact_ids,skill_ids'],
            'requirements.*.requirement' => ['required', 'string', 'min:1', 'max:500'],
            'requirements.*.priority' => ['required', Rule::in(['required', 'preferred', 'unspecified'])],
            'requirements.*.evidence_quote' => ['required', 'string', 'min:1', 'max:800'],
            'requirements.*.assessment' => ['required', Rule::in(['met', 'partial', 'not_proven'])],
            'requirements.*.fact_ids' => ['present', 'array', 'max:100'],
            'requirements.*.fact_ids.*' => ['integer', 'min:1'],
            'requirements.*.skill_ids' => ['present', 'array', 'max:200'],
            'requirements.*.skill_ids.*' => ['integer', 'min:1'],
        ]);
        if ($validator->fails()) {
            return false;
        }
        $validated = $validator->validated();

        $factIds = array_map('intval', array_column($payload['verified_profile']['facts'], 'id'));
        $skillIds = array_map('intval', array_column($payload['verified_profile']['skills'], 'id'));
        foreach (array_merge($validated['fit_points'], $validated['draft_paragraphs']) as $point) {
            if ($point['fact_ids'] === [] && $point['skill_ids'] === []) {
                return false;
            }
            if (array_diff($point['fact_ids'], $factIds) !== [] || array_diff($point['skill_ids'], $skillIds) !== []) {
                return false;
            }
        }

        $description = $this->normalizeEvidenceText($payload['job']['description']);
        foreach ($validated['requirements'] as $requirement) {
            $evidenceQuote = $this->normalizeEvidenceText($requirement['evidence_quote']);
            if (
                $evidenceQuote === ''
                || ! str_contains($description, $evidenceQuote)
                || array_diff($requirement['fact_ids'], $factIds) !== []
                || array_diff($requirement['skill_ids'], $skillIds) !== []
            ) {
                return false;
            }

            $hasProfileEvidence = $requirement['fact_ids'] !== [] || $requirement['skill_ids'] !== [];
            if (
                ($requirement['assessment'] === 'not_proven' && $hasProfileEvidence)
                || ($requirement['assessment'] !== 'not_proven' && ! $hasProfileEvidence)
            ) {
                return false;
            }
        }

        return true;
    }

    private function normalizeEvidenceText(string $text): string
    {
        $normalized = preg_replace('/\s+/u', ' ', mb_strtolower(trim($text), 'UTF-8'));
        if ($normalized === null) {
            throw new \UnexpectedValueException('Could not normalize requirement evidence.');
        }

        return $normalized;
    }

    private function fail(int $runId, string $errorCode): void
    {
        DB::transaction(function () use ($errorCode, $runId): void {
            $run = CareerAgentPreparationRun::query()->lockForUpdate()->find($runId);
            if ($run === null || in_array($run->status, [
                CareerAgentPreparationRun::STATUS_COMPLETED,
                CareerAgentPreparationRun::STATUS_FAILED,
            ], true)) {
                return;
            }
            $this->markFailed($run, $errorCode);
        });
    }

    private function markFailed(CareerAgentPreparationRun $run, string $errorCode): void
    {
        $run->update([
            'status' => CareerAgentPreparationRun::STATUS_FAILED,
            'error_code' => $errorCode,
            'result' => null,
        ]);

        CareerAgentAuditEvent::query()->create([
            'event_type' => 'agent_preparation_failed',
            'actor_user_id' => null,
            'new_state' => [
                'run_id' => $run->id,
                'job_id' => $run->job_id,
                'error_code' => $errorCode,
            ],
        ]);
    }
}
