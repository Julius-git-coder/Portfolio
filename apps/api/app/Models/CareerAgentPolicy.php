<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Attributes\Fillable;
use Illuminate\Database\Eloquent\Model;

#[Fillable([
    'version',
    'minimum_match_score',
    'minimum_employer_verification',
    'maximum_applications_per_day',
    'duplicate_prevention_enabled',
    'automatic_cv_selection_enabled',
    'automatic_cover_letter_generation_enabled',
    'automatic_submission_enabled',
    'sensitive_question_handling',
    'unsupported_method_handling',
    'whatsapp_alerts_enabled',
    'email_alerts_enabled',
    'is_active',
    'created_by',
])]
class CareerAgentPolicy extends Model
{
    protected function casts(): array
    {
        return [
            'minimum_match_score' => 'integer',
            'maximum_applications_per_day' => 'integer',
            'duplicate_prevention_enabled' => 'boolean',
            'automatic_cv_selection_enabled' => 'boolean',
            'automatic_cover_letter_generation_enabled' => 'boolean',
            'automatic_submission_enabled' => 'boolean',
            'whatsapp_alerts_enabled' => 'boolean',
            'email_alerts_enabled' => 'boolean',
            'is_active' => 'boolean',
        ];
    }
}
