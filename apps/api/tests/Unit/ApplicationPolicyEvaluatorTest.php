<?php

namespace Tests\Unit;

use App\Models\CareerAgentControl;
use App\Models\CareerAgentPolicy;
use App\Services\CareerAgent\ApplicationPolicyEvaluator;
use App\Services\CareerAgent\ApplicationPolicyInput;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Tests\TestCase;

class ApplicationPolicyEvaluatorTest extends TestCase
{
    use RefreshDatabase;

    public function test_eligible_application_is_allowed_without_a_per_application_approval_gate(): void
    {
        $decision = app(ApplicationPolicyEvaluator::class)->evaluate(
            $this->eligibleInput(),
            CareerAgentPolicy::query()->where('is_active', true)->firstOrFail(),
            CareerAgentControl::query()->firstOrFail(),
        );

        $this->assertTrue($decision->allowed);
        $this->assertSame([], $decision->reasons);
    }

    public function test_policy_blocks_every_unsafe_or_ineligible_condition(): void
    {
        $policy = CareerAgentPolicy::query()->where('is_active', true)->firstOrFail();
        $control = CareerAgentControl::query()->firstOrFail();
        $control->update(['is_paused' => true, 'emergency_stop' => true]);

        $input = new ApplicationPolicyInput(
            matchScore: 79,
            employerVerification: 'unverified',
            officialSource: false,
            submissionPermitted: false,
            duplicate: true,
            dailySubmissionAttempts: 10,
            profileVerified: false,
            answersGrounded: false,
            hasSensitiveQuestion: true,
            supportedMethod: false,
        );

        $decision = app(ApplicationPolicyEvaluator::class)->evaluate($input, $policy, $control);

        $this->assertFalse($decision->allowed);
        $this->assertEqualsCanonicalizing([
            'emergency_stop_active',
            'agent_paused',
            'match_below_threshold',
            'employer_not_verified',
            'source_not_official',
            'submission_not_permitted',
            'duplicate_application',
            'daily_limit_reached',
            'profile_not_verified',
            'application_answers_not_grounded',
            'sensitive_question_requires_exception',
            'unsupported_submission_method',
        ], $decision->reasons);
    }

    public function test_employer_threshold_can_be_set_to_verified_only(): void
    {
        $policy = CareerAgentPolicy::query()->where('is_active', true)->firstOrFail();
        $policy->update(['minimum_employer_verification' => 'verified_only']);
        $input = new ApplicationPolicyInput(
            matchScore: 90,
            employerVerification: 'sufficiently_evidenced',
            officialSource: true,
            submissionPermitted: true,
            duplicate: false,
            dailySubmissionAttempts: 0,
            profileVerified: true,
            answersGrounded: true,
            hasSensitiveQuestion: false,
            supportedMethod: true,
        );

        $decision = app(ApplicationPolicyEvaluator::class)->evaluate(
            $input,
            $policy,
            CareerAgentControl::query()->firstOrFail(),
        );

        $this->assertFalse($decision->allowed);
        $this->assertContains('employer_not_verified', $decision->reasons);
    }

    public function test_duplicate_prevention_cannot_be_disabled_even_if_policy_data_is_invalid(): void
    {
        $policy = CareerAgentPolicy::query()->where('is_active', true)->firstOrFail();
        $policy->update(['duplicate_prevention_enabled' => false]);

        $decision = app(ApplicationPolicyEvaluator::class)->evaluate(
            $this->eligibleInput(),
            $policy,
            CareerAgentControl::query()->firstOrFail(),
        );

        $this->assertFalse($decision->allowed);
        $this->assertContains('duplicate_prevention_disabled', $decision->reasons);
    }

    private function eligibleInput(): ApplicationPolicyInput
    {
        return new ApplicationPolicyInput(
            matchScore: 90,
            employerVerification: 'sufficiently_evidenced',
            officialSource: true,
            submissionPermitted: true,
            duplicate: false,
            dailySubmissionAttempts: 0,
            profileVerified: true,
            answersGrounded: true,
            hasSensitiveQuestion: false,
            supportedMethod: true,
        );
    }
}
