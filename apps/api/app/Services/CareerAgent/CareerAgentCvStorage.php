<?php

namespace App\Services\CareerAgent;

use InvalidArgumentException;

class CareerAgentCvStorage
{
    public function privateDiskName(): string
    {
        $diskName = config('career_agent.cv_storage_disk');
        if (! is_string($diskName) || trim($diskName) === '') {
            throw new InvalidArgumentException('Private CV storage is not configured for this environment.');
        }

        $diskConfig = config("filesystems.disks.{$diskName}");
        if (
            ! is_array($diskConfig)
            || ! isset($diskConfig['driver'])
            || ($diskConfig['visibility'] ?? null) === 'public'
        ) {
            throw new InvalidArgumentException('The configured CV storage disk is not private or available.');
        }

        if (! app()->environment('local', 'testing') && $diskConfig['driver'] !== 's3') {
            throw new InvalidArgumentException('Non-development CV storage requires a configured private S3-compatible object-storage disk.');
        }

        return $diskName;
    }
}
