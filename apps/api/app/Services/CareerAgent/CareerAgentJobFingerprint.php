<?php

namespace App\Services\CareerAgent;

use App\Models\CareerAgentJob;

class CareerAgentJobFingerprint
{
    public function for(CareerAgentJob $job): string
    {
        return hash('sha256', json_encode([
            'title' => $job->title,
            'content_text' => $job->content_text,
            'location' => $job->location,
            'departments' => $job->departments ?? [],
            'offices' => $job->offices ?? [],
        ], JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES | JSON_THROW_ON_ERROR));
    }
}
