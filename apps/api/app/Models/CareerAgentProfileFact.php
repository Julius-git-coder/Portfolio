<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Attributes\Fillable;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

#[Fillable([
    'fact_type',
    'fact',
    'evidence_note',
    'cv_document_id',
    'is_verified',
    'created_by',
    'verified_by',
    'verified_at',
])]
class CareerAgentProfileFact extends Model
{
    public const FACT_TYPES = [
        'employment',
        'education',
        'certification',
        'project',
        'achievement',
    ];

    protected function casts(): array
    {
        return [
            'fact' => 'encrypted',
            'evidence_note' => 'encrypted',
            'is_verified' => 'boolean',
            'verified_at' => 'datetime',
        ];
    }

    public function cvDocument(): BelongsTo
    {
        return $this->belongsTo(CareerAgentCvDocument::class);
    }
}
