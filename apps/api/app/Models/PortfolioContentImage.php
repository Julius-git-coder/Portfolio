<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Attributes\Fillable;
use Illuminate\Database\Eloquent\Model;

#[Fillable([
    'uuid',
    'storage_disk',
    'storage_path',
    'mime_type',
    'size_bytes',
    'created_by',
])]
class PortfolioContentImage extends Model
{
    protected function casts(): array
    {
        return [
            'size_bytes' => 'integer',
        ];
    }
}
