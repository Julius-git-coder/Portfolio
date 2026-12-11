<?php

use App\Models\CareerAgentAuditEvent;
use App\Models\CareerAgentPolicy;
use Illuminate\Database\Migrations\Migration;
use Illuminate\Support\Facades\DB;

return new class extends Migration
{
    public function up(): void
    {
        DB::transaction(function (): void {
            $current = CareerAgentPolicy::query()
                ->where('is_active', true)
                ->orderByDesc('version')
                ->lockForUpdate()
                ->first();

            if ($current === null || $current->minimum_match_score === 90) {
                return;
            }

            $previousState = $this->policyState($current);
            $current->update(['is_active' => false]);
            $next = CareerAgentPolicy::query()->create([
                'version' => ((int) CareerAgentPolicy::query()->max('version')) + 1,
                'minimum_match_score' => 90,
                'minimum_employer_verification' => $current->minimum_employer_verification,
                'maximum_applications_per_day' => $current->maximum_applications_per_day,
                'duplicate_prevention_enabled' => $current->duplicate_prevention_enabled,
                'automatic_cv_selection_enabled' => $current->automatic_cv_selection_enabled,
                'automatic_cover_letter_generation_enabled' => $current->automatic_cover_letter_generation_enabled,
                'automatic_submission_enabled' => $current->automatic_submission_enabled,
                'sensitive_question_handling' => $current->sensitive_question_handling,
                'unsupported_method_handling' => $current->unsupported_method_handling,
                'whatsapp_alerts_enabled' => $current->whatsapp_alerts_enabled,
                'email_alerts_enabled' => $current->email_alerts_enabled,
                'is_active' => true,
                'created_by' => null,
            ]);

            CareerAgentAuditEvent::query()->create([
                'event_type' => 'policy_updated',
                'actor_user_id' => null,
                'policy_version' => $next->version,
                'previous_state' => $previousState,
                'new_state' => $this->policyState($next),
            ]);
        });
    }

    public function down(): void
    {
        // Policy history is append-only; rollback must not reactivate an older policy.
    }

    private function policyState(CareerAgentPolicy $policy): array
    {
        return [
            'version' => $policy->version,
            'minimum_match_score' => $policy->minimum_match_score,
            'minimum_employer_verification' => $policy->minimum_employer_verification,
            'maximum_applications_per_day' => $policy->maximum_applications_per_day,
            'duplicate_prevention_enabled' => $policy->duplicate_prevention_enabled,
            'automatic_cv_selection_enabled' => $policy->automatic_cv_selection_enabled,
            'automatic_cover_letter_generation_enabled' => $policy->automatic_cover_letter_generation_enabled,
            'automatic_submission_enabled' => $policy->automatic_submission_enabled,
            'sensitive_question_handling' => $policy->sensitive_question_handling,
            'unsupported_method_handling' => $policy->unsupported_method_handling,
            'whatsapp_alerts_enabled' => $policy->whatsapp_alerts_enabled,
            'email_alerts_enabled' => $policy->email_alerts_enabled,
        ];
    }
};
