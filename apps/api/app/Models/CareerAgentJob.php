<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Attributes\Fillable;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Database\Eloquent\Relations\HasMany;
use Illuminate\Database\Eloquent\Relations\HasOne;

#[Fillable([
    'source_id',
    'provider_job_id',
    'title',
    'location',
    'absolute_url',
    'content_text',
    'departments',
    'offices',
    'external_updated_at',
    'synced_at',
])]
class CareerAgentJob extends Model
{
    protected function casts(): array
    {
        return [
            'departments' => 'array',
            'offices' => 'array',
            'external_updated_at' => 'datetime',
            'synced_at' => 'datetime',
        ];
    }

    public function source(): BelongsTo
    {
        return $this->belongsTo(CareerAgentSource::class, 'source_id');
    }

    public function evaluations(): HasMany
    {
        return $this->hasMany(CareerAgentJobEvaluation::class, 'job_id');
    }

    public function latestEvaluation(): HasOne
    {
        return $this->hasOne(CareerAgentJobEvaluation::class, 'job_id')->latestOfMany();
    }

    public function preparationRuns(): HasMany
    {
        return $this->hasMany(CareerAgentPreparationRun::class, 'job_id');
    }

    public function latestPreparation(): HasOne
    {
        return $this->hasOne(CareerAgentPreparationRun::class, 'job_id')->latestOfMany();
    }
}
