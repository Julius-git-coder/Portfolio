<?php

return [
    'image_storage_disk' => env(
        'PORTFOLIO_CONTENT_IMAGE_STORAGE_DISK',
        env('APP_ENV') === 'local' ? 'portfolio_media_local' : null,
    ),
];
