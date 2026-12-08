<?php

namespace App\Console\Commands;

use App\Models\CareerAgentAuditEvent;
use App\Models\CareerAgentCvDocument;
use App\Services\CareerAgent\CareerAgentCvStorage;
use Illuminate\Console\Command;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Storage;
use InvalidArgumentException;
use RuntimeException;

class PurgeExpiredCareerAgentCvs extends Command
{
    protected $signature = 'career-agent:purge-expired-cvs';

    protected $description = 'Permanently remove expired private career-agent CVs';

    public function handle(CareerAgentCvStorage $cvStorage): int
    {
        $now = now();
        $expiredDocuments = CareerAgentCvDocument::query()
            ->whereNotNull('expires_at')
            ->where('expires_at', '<=', $now);
        if (! $expiredDocuments->exists()) {
            $this->info('No expired CV documents to delete.');

            return self::SUCCESS;
        }

        try {
            $diskName = $cvStorage->privateDiskName();
        } catch (InvalidArgumentException $exception) {
            $this->error($exception->getMessage());

            return self::FAILURE;
        }

        $purgedCount = 0;
        $expiredDocuments
            ->orderBy('id')
            ->chunkById(100, function ($documents) use ($diskName, &$purgedCount): void {
                foreach ($documents as $candidate) {
                    DB::transaction(function () use ($candidate, $diskName, &$purgedCount): void {
                        $document = CareerAgentCvDocument::query()
                            ->lockForUpdate()
                            ->find($candidate->id);
                        if (
                            $document === null
                            || $document->expires_at === null
                            || $document->expires_at->isFuture()
                        ) {
                            return;
                        }

                        if ($document->storage_disk !== $diskName) {
                            throw new RuntimeException('An expired CV uses a storage disk that is not configured for this environment.');
                        }

                        CareerAgentAuditEvent::query()->create([
                            'event_type' => 'cv_retention_deleted',
                            'new_state' => [
                                'document_id' => $document->id,
                                'retention_days' => config('career_agent.cv_retention_days'),
                            ],
                        ]);

                        $disk = Storage::disk($diskName);
                        if ($disk->exists($document->storage_path) && ! $disk->delete($document->storage_path)) {
                            throw new RuntimeException('Private CV storage failed to delete an expired document.');
                        }

                        if (! $document->delete()) {
                            throw new RuntimeException('Expired CV document metadata could not be deleted.');
                        }

                        $purgedCount++;
                    });
                }
            });

        $this->info("Deleted {$purgedCount} expired CV document(s).");

        return self::SUCCESS;
    }
}
