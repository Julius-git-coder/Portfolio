<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Attributes\Fillable;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

#[Fillable([
    'job_id',
    'requested_by',
    'status',
    'model',
    'profile_fact_ids',
    'profile_skill_ids',
    'job_fingerprint',
    'profile_fingerprint',
    'result',
    'error_code',
    'review_status',
    'reviewed_by',
    'reviewed_at',
    'expires_at',
])]
class CareerAgentPreparationRun extends Model
{
    public const STATUS_QUEUED = 'queued';

    public const STATUS_PROCESSING = 'processing';

    public const STATUS_COMPLETED = 'completed';

    public const STATUS_FAILED = 'failed';

    protected function casts(): array
    {
        return [
            'profile_fact_ids' => 'array',
            'profile_skill_ids' => 'array',
            'result' => 'encrypted:array',
            'reviewed_at' => 'datetime',
            'expires_at' => 'datetime',
        ];
    }

    public function job(): BelongsTo
    {
        return $this->belongsTo(CareerAgentJob::class, 'job_id');
    }
}
