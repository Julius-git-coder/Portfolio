<?php

namespace App\Console\Commands;

use App\Models\CareerAgentAuditEvent;
use App\Models\CareerAgentPreparationRun;
use Illuminate\Console\Command;
use Illuminate\Support\Facades\DB;

class PurgeExpiredCareerAgentPreparationRuns extends Command
{
    protected $signature = 'career-agent:purge-expired-preparations';

    protected $description = 'Permanently remove expired, encrypted career-agent preparation drafts';

    public function handle(): int
    {
        $now = now();
        $expiredRuns = CareerAgentPreparationRun::query()
            ->where('expires_at', '<=', $now);
        if (! $expiredRuns->exists()) {
            $this->info('No expired preparation runs to delete.');

            return self::SUCCESS;
        }

        $purgedCount = 0;
        $expiredRuns
            ->orderBy('id')
            ->chunkById(100, function ($runs) use (&$purgedCount): void {
                foreach ($runs as $candidate) {
                    DB::transaction(function () use ($candidate, &$purgedCount): void {
                        $run = CareerAgentPreparationRun::query()
                            ->lockForUpdate()
                            ->find($candidate->id);
                        if ($run === null || $run->expires_at->isFuture()) {
                            return;
                        }

                        CareerAgentAuditEvent::query()->create([
                            'event_type' => 'agent_preparation_retention_deleted',
                            'new_state' => [
                                'run_id' => $run->id,
                                'job_id' => $run->job_id,
                                'retention_days' => config('career_agent.preparation.retention_days'),
                            ],
                        ]);
                        $run->delete();
                        $purgedCount++;
                    });
                }
            });

        $this->info("Deleted {$purgedCount} expired preparation run(s).");

        return self::SUCCESS;
    }
}
