<?php

namespace App\Console\Commands;

use App\Models\CareerAgentControl;
use App\Models\CareerAgentSource;
use App\Services\CareerAgent\CareerAgentJobEvaluationService;
use App\Services\CareerAgent\CareerAgentSourceSyncService;
use App\Services\CareerAgent\GreenhouseConnectorException;
use Illuminate\Console\Command;

class SyncCareerAgentSources extends Command
{
    protected $signature = 'career-agent:sync-sources';

    protected $description = 'Synchronize enabled Greenhouse sources and refresh job match scores';

    public function handle(
        CareerAgentSourceSyncService $sourceSync,
        CareerAgentJobEvaluationService $evaluationService,
    ): int {
        $control = CareerAgentControl::query()->findOrFail(1);
        if ($control->is_paused || $control->emergency_stop) {
            $this->info('Career-agent processing is paused; no sources were synchronized.');

            return self::SUCCESS;
        }

        $hadFailures = false;
        $sources = CareerAgentSource::query()
            ->where('is_enabled', true)
            ->orderBy('id')
            ->get();

        foreach ($sources as $source) {
            try {
                $result = $sourceSync->sync($source, null);
            } catch (GreenhouseConnectorException $exception) {
                if ($exception->reason !== 'source_disabled') {
                    $hadFailures = true;
                    $this->warn("Could not sync {$source->company_name}: {$exception->reason}");
                }

                continue;
            }

            $evaluated = 0;
            $source->jobs()
                ->orderBy('id')
                ->chunkById(100, function ($jobs) use ($evaluationService, &$evaluated): void {
                    foreach ($jobs as $job) {
                        $evaluationService->evaluate($job, null, skipIfCurrent: true);
                        $evaluated++;
                    }
                });

            $this->info("Synced {$source->company_name}: {$result['synced']} listing(s); refreshed {$evaluated} match score(s).");
        }

        return $hadFailures ? self::FAILURE : self::SUCCESS;
    }
}
