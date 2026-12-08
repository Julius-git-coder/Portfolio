<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Attributes\Fillable;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

#[Fillable([
    'user_id',
    'name',
    'original_filename',
    'mime_type',
    'size_bytes',
    'storage_disk',
    'storage_path',
    'expires_at',
])]
class CareerAgentCvDocument extends Model
{
    protected function casts(): array
    {
        return [
            'name' => 'encrypted',
            'original_filename' => 'encrypted',
            'size_bytes' => 'integer',
            'expires_at' => 'immutable_datetime',
        ];
    }

    public function user(): BelongsTo
    {
        return $this->belongsTo(User::class);
    }
}
