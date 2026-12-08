<?php

return [
    'cv_storage_disk' => env(
        'CAREER_AGENT_CV_STORAGE_DISK',
        env('APP_ENV') === 'local' ? 'career_agent_private' : null,
    ),
];
