<?php

namespace App\Services\CareerAgent;

use App\Models\CareerAgentControl;
use App\Models\CareerAgentPolicy;

class ApplicationPolicyEvaluator
{
    public function evaluate(
        ApplicationPolicyInput $input,
        CareerAgentPolicy $policy,
        CareerAgentControl $control,
    ): ApplicationPolicyDecision {
        $reasons = [];

        if (! $policy->is_active) {
            $reasons[] = 'policy_not_active';
        }

        if ($control->emergency_stop) {
            $reasons[] = 'emergency_stop_active';
        }

        if ($control->is_paused) {
            $reasons[] = 'agent_paused';
        }

        if (! $policy->automatic_submission_enabled) {
            $reasons[] = 'automatic_submission_disabled';
        }

        if ($policy->minimum_match_score < 0 || $policy->minimum_match_score > 100) {
            $reasons[] = 'invalid_policy_match_threshold';
        } elseif ($input->matchScore < 0 || $input->matchScore > 100) {
            $reasons[] = 'invalid_match_score';
        } elseif ($input->matchScore < $policy->minimum_match_score) {
            $reasons[] = 'match_below_threshold';
        }

        if (! in_array($policy->minimum_employer_verification, [
            'verified_only',
            'verified_or_sufficiently_evidenced',
        ], true)) {
            $reasons[] = 'invalid_employer_verification_policy';
        }

        $acceptedEmployerStatuses = $policy->minimum_employer_verification === 'verified_only'
            ? ['verified']
            : ['verified', 'sufficiently_evidenced'];

        if (! in_array($input->employerVerification, $acceptedEmployerStatuses, true)) {
            $reasons[] = 'employer_not_verified';
        }

        if (! $input->officialSource) {
            $reasons[] = 'source_not_official';
        }

        if (! $input->submissionPermitted) {
            $reasons[] = 'submission_not_permitted';
        }

        if (! $policy->duplicate_prevention_enabled) {
            $reasons[] = 'duplicate_prevention_disabled';
        }

        if ($input->duplicate) {
            $reasons[] = 'duplicate_application';
        }

        if ($policy->maximum_applications_per_day < 1) {
            $reasons[] = 'invalid_daily_limit_policy';
        } elseif ($input->dailySubmissionAttempts < 0) {
            $reasons[] = 'invalid_daily_attempt_count';
        } elseif ($input->dailySubmissionAttempts >= $policy->maximum_applications_per_day) {
            $reasons[] = 'daily_limit_reached';
        }

        if (! $input->profileVerified) {
            $reasons[] = 'profile_not_verified';
        }

        if (! $input->answersGrounded) {
            $reasons[] = 'application_answers_not_grounded';
        }

        if ($input->hasSensitiveQuestion) {
            $reasons[] = 'sensitive_question_requires_exception';
        }

        if ($policy->sensitive_question_handling !== 'manual_exception') {
            $reasons[] = 'invalid_sensitive_question_policy';
        }

        if (! $input->supportedMethod) {
            $reasons[] = 'unsupported_submission_method';
        }

        if ($policy->unsupported_method_handling !== 'manual_exception') {
            $reasons[] = 'invalid_unsupported_method_policy';
        }

        return new ApplicationPolicyDecision(
            allowed: $reasons === [],
            reasons: $reasons,
        );
    }
}
