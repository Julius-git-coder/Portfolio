<?php

namespace App\Services\CareerAgent;

use App\Models\CareerAgentJob;
use App\Models\CareerAgentPreparationRun;

class CareerAgentPreparationRunPresenter
{
    public function __construct(
        private readonly CareerAgentJobFingerprint $jobFingerprint,
    ) {}

    public function present(
        CareerAgentPreparationRun $run,
        string $currentProfileFingerprint,
        ?CareerAgentJob $job = null,
    ): array {
        $job ??= $run->job;
        $isStale = $job === null
            || $run->job_fingerprint === null
            || $run->profile_fingerprint === null
            || ! hash_equals($run->job_fingerprint, $this->jobFingerprint->for($job))
            || ! hash_equals($run->profile_fingerprint, $currentProfileFingerprint);

        return [
            'id' => $run->id,
            'job_id' => $run->job_id,
            'status' => $run->status,
            'model' => $run->model,
            'result' => $run->status === CareerAgentPreparationRun::STATUS_COMPLETED
                ? $run->result
                : null,
            'error_code' => $run->error_code,
            'error_message' => $this->errorMessage($run->error_code),
            'review_status' => $run->review_status,
            'reviewed_at' => $run->reviewed_at,
            'is_stale' => $run->status === CareerAgentPreparationRun::STATUS_COMPLETED && $isStale,
            'expires_at' => $run->expires_at,
            'created_at' => $run->created_at,
        ];
    }

    private function errorMessage(?string $errorCode): ?string
    {
        return match ($errorCode) {
            'worker_not_configured' => 'The AI worker is not configured.',
            'worker_unavailable' => 'The AI worker is temporarily unavailable.',
            'worker_auth_failed' => 'The AI worker authentication settings do not match.',
            'job_unavailable' => 'The job listing is no longer available.',
            'source_disabled' => 'The job source was disabled before preparation started.',
            'model_not_configured' => 'The AI model is not configured on the worker.',
            'model_schema_validation_failed' => 'Groq could not validate the structured response. No draft was saved; try again, and contact support if it repeats.',
            'model_rate_limited' => 'Groq rate-limited this request. Wait for the provider limit window to reset before retrying; repeated failures may require a higher account limit.',
            'model_auth_failed' => 'Groq rejected the configured API credentials. Verify the provider API key.',
            'model_request_rejected' => 'Groq rejected the request. Check the configured model and request limits.',
            'model_unavailable' => 'The AI provider could not complete this preparation.',
            'profile_evidence_changed' => 'Verified profile evidence changed before preparation started. Run it again.',
            'agent_paused' => 'Career-agent processing is paused or the emergency stop is active.',
            'invalid_model_output' => 'The AI response did not meet the required evidence format.',
            'preparation_expired' => 'This preparation expired before it could be processed.',
            'processing_failed' => 'The preparation run failed. Please try again.',
            default => null,
        };
    }
}
