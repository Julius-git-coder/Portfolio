<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Attributes\Fillable;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

#[Fillable([
    'job_id',
    'score',
    'minimum_match_score',
    'policy_version',
    'job_fingerprint',
    'profile_skills_snapshot',
    'matched_evidence',
    'missing_skills',
    'outcome',
    'submission_state',
    'created_by',
    'evaluated_at',
])]
class CareerAgentJobEvaluation extends Model
{
    protected function casts(): array
    {
        return [
            'score' => 'integer',
            'minimum_match_score' => 'integer',
            'policy_version' => 'integer',
            'profile_skills_snapshot' => 'array',
            'matched_evidence' => 'array',
            'missing_skills' => 'array',
            'evaluated_at' => 'datetime',
        ];
    }

    public function job(): BelongsTo
    {
        return $this->belongsTo(CareerAgentJob::class, 'job_id');
    }
}
