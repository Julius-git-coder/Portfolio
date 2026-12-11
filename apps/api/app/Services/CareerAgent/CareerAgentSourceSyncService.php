<?php

namespace App\Services\CareerAgent;

use App\Models\CareerAgentAuditEvent;
use App\Models\CareerAgentSource;
use Illuminate\Support\Facades\DB;

class CareerAgentSourceSyncService
{
    public function __construct(
        private readonly GreenhouseJobBoardConnector $connector,
    ) {}

    public function sync(CareerAgentSource $source, ?int $actorUserId): array
    {
        if (! $source->is_enabled) {
            throw new GreenhouseConnectorException('source_disabled');
        }

        try {
            $result = $this->connector->sync($source);
        } catch (GreenhouseConnectorException $exception) {
            if ($exception->reason !== 'source_disabled') {
                DB::transaction(function () use ($actorUserId, $exception, $source): void {
                    $source->update([
                        'health_status' => 'error',
                        'last_sync_error' => $exception->reason,
                    ]);

                    CareerAgentAuditEvent::query()->create([
                        'event_type' => 'job_source_sync_failed',
                        'actor_user_id' => $actorUserId,
                        'new_state' => [
                            'source_id' => $source->id,
                            'provider' => $source->provider,
                            'reason' => $exception->reason,
                        ],
                    ]);
                });
            }

            throw $exception;
        }

        DB::transaction(function () use ($actorUserId, $result, $source): void {
            $source->update([
                'health_status' => 'healthy',
                'last_synced_at' => now(),
                'last_sync_error' => null,
            ]);

            CareerAgentAuditEvent::query()->create([
                'event_type' => 'job_source_synced',
                'actor_user_id' => $actorUserId,
                'new_state' => [
                    'source_id' => $source->id,
                    'provider' => $source->provider,
                    ...$result,
                ],
            ]);
        });

        return $result;
    }
}
