<?php

namespace App\Jobs;

use App\Models\CareerAgentAuditEvent;
use App\Models\CareerAgentPreparationRun;
use App\Services\CareerAgent\CareerAgentPreparationService;
use Illuminate\Contracts\Queue\ShouldQueue;
use Illuminate\Foundation\Queue\Queueable;
use Throwable;

class ProcessCareerAgentPreparationRun implements ShouldQueue
{
    use Queueable;

    public int $tries = 1;

    public int $timeout = 60;

    public function __construct(public readonly int $runId) {}

    public function handle(CareerAgentPreparationService $service): void
    {
        $service->process($this->runId);
    }

    public function failed(?Throwable $exception): void
    {
        $run = CareerAgentPreparationRun::query()->find($this->runId);
        if ($run === null || in_array($run->status, [
            CareerAgentPreparationRun::STATUS_COMPLETED,
            CareerAgentPreparationRun::STATUS_FAILED,
        ], true)) {
            return;
        }

        $run->update([
            'status' => CareerAgentPreparationRun::STATUS_FAILED,
            'error_code' => 'processing_failed',
            'result' => null,
        ]);
        CareerAgentAuditEvent::query()->create([
            'event_type' => 'agent_preparation_failed',
            'actor_user_id' => null,
            'new_state' => [
                'run_id' => $run->id,
                'job_id' => $run->job_id,
                'error_code' => 'processing_failed',
            ],
        ]);
    }
}
