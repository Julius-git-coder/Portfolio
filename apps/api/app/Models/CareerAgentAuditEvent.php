<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Attributes\Fillable;
use Illuminate\Database\Eloquent\Model;

#[Fillable([
    'event_type',
    'actor_user_id',
    'policy_version',
    'previous_state',
    'new_state',
    'reason',
])]
class CareerAgentAuditEvent extends Model
{
    protected function casts(): array
    {
        return [
            'previous_state' => 'array',
            'new_state' => 'array',
        ];
    }
}
