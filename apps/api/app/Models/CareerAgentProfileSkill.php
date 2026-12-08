<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Attributes\Fillable;
use Illuminate\Database\Eloquent\Model;

#[Fillable([
    'skill',
    'evidence_note',
    'is_verified',
    'created_by',
    'verified_by',
    'verified_at',
])]
class CareerAgentProfileSkill extends Model
{
    protected function casts(): array
    {
        return [
            'is_verified' => 'boolean',
            'verified_at' => 'datetime',
        ];
    }
}
