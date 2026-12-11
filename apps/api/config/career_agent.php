<?php

$cvRetentionDays = filter_var(
    (string) env('CAREER_AGENT_CV_RETENTION_DAYS', 30),
    FILTER_VALIDATE_INT,
    ['options' => ['min_range' => 1, 'max_range' => 3650]],
);

$preparationRetentionDays = filter_var(
    (string) env('CAREER_AGENT_PREPARATION_RETENTION_DAYS', 30),
    FILTER_VALIDATE_INT,
    ['options' => ['min_range' => 1, 'max_range' => 3650]],
);

if ($cvRetentionDays === false) {
    throw new InvalidArgumentException('CAREER_AGENT_CV_RETENTION_DAYS must be between 1 and 3650 days.');
}

if ($preparationRetentionDays === false) {
    throw new InvalidArgumentException('CAREER_AGENT_PREPARATION_RETENTION_DAYS must be between 1 and 3650 days.');
}

return [
    'cv_storage_disk' => env(
        'CAREER_AGENT_CV_STORAGE_DISK',
        env('APP_ENV') === 'local' ? 'career_agent_private' : null,
    ),
    'cv_retention_days' => $cvRetentionDays,
    'preparation' => [
        'worker_url' => env('CAREER_AGENT_WORKER_URL'),
        'worker_token' => env('CAREER_AGENT_WORKER_TOKEN'),
        'retention_days' => $preparationRetentionDays,
        'worker_timeout_seconds' => 45,
    ],
];
