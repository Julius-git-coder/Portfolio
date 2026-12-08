<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Attributes\Fillable;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\HasMany;

#[Fillable([
    'provider',
    'company_name',
    'board_token',
    'permission_notes',
    'is_enabled',
    'health_status',
    'last_synced_at',
    'last_sync_error',
])]
class CareerAgentSource extends Model
{
    protected function casts(): array
    {
        return [
            'is_enabled' => 'boolean',
            'last_synced_at' => 'datetime',
        ];
    }

    public function jobs(): HasMany
    {
        return $this->hasMany(CareerAgentJob::class, 'source_id');
    }
}
