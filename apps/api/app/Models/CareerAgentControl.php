<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Attributes\Fillable;
use Illuminate\Database\Eloquent\Model;

#[Fillable(['is_paused', 'emergency_stop'])]
class CareerAgentControl extends Model
{
    protected function casts(): array
    {
        return [
            'is_paused' => 'boolean',
            'emergency_stop' => 'boolean',
        ];
    }
}
