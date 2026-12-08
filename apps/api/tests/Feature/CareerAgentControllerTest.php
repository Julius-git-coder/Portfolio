<?php

namespace Tests\Feature;

use App\Models\CareerAgentAuditEvent;
use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Tests\TestCase;

class CareerAgentControllerTest extends TestCase
{
    use RefreshDatabase;

    public function test_career_agent_settings_require_an_admin_session(): void
    {
        $this->getJson('/api/v1/admin/career-agent')->assertUnauthorized();
        $this->putJson('/api/v1/admin/career-agent/policy', [])->assertUnauthorized();
        $this->patchJson('/api/v1/admin/career-agent/controls', [])->assertUnauthorized();
    }

    public function test_admin_receives_initial_policy_and_fail_closed_readiness(): void
    {
        $this->signInAdmin();

        $this->getJson('/api/v1/admin/career-agent')
            ->assertOk()
            ->assertJsonPath('policy.version', 1)
            ->assertJsonPath('policy.minimum_match_score', 80)
            ->assertJsonPath('policy.maximum_applications_per_day', 10)
            ->assertJsonPath('policy.automatic_submission_enabled', true)
            ->assertJsonPath('controls.is_paused', false)
            ->assertJsonPath('controls.emergency_stop', false)
            ->assertJsonPath('execution.ready', false);
    }

    public function test_policy_update_creates_a_new_version_and_audit_event(): void
    {
        $admin = $this->signInAdmin();
        $policy = [
            'minimum_match_score' => 85,
            'minimum_employer_verification' => 'verified_only',
            'maximum_applications_per_day' => 7,
            'duplicate_prevention_enabled' => true,
            'automatic_cv_selection_enabled' => true,
            'automatic_cover_letter_generation_enabled' => true,
            'automatic_submission_enabled' => false,
            'sensitive_question_handling' => 'manual_exception',
            'unsupported_method_handling' => 'manual_exception',
            'whatsapp_alerts_enabled' => false,
            'email_alerts_enabled' => true,
        ];

        $this->putJson('/api/v1/admin/career-agent/policy', $policy)
            ->assertOk()
            ->assertJsonPath('policy.version', 2)
            ->assertJsonPath('policy.minimum_match_score', 85)
            ->assertJsonPath('policy.automatic_submission_enabled', false);

        $this->assertDatabaseHas('career_agent_policies', [
            'version' => 1,
            'is_active' => false,
        ]);
        $this->assertDatabaseHas('career_agent_policies', [
            'version' => 2,
            'created_by' => $admin->id,
            'is_active' => true,
        ]);
        $this->assertDatabaseHas('career_agent_audit_events', [
            'event_type' => 'policy_updated',
            'actor_user_id' => $admin->id,
            'policy_version' => 2,
        ]);
    }

    public function test_sensitive_question_policy_cannot_be_changed_to_automatic(): void
    {
        $this->signInAdmin();

        $this->putJson('/api/v1/admin/career-agent/policy', [
            'minimum_match_score' => 80,
            'minimum_employer_verification' => 'verified_or_sufficiently_evidenced',
            'maximum_applications_per_day' => 10,
            'duplicate_prevention_enabled' => true,
            'automatic_cv_selection_enabled' => true,
            'automatic_cover_letter_generation_enabled' => true,
            'automatic_submission_enabled' => true,
            'sensitive_question_handling' => 'automatic',
            'unsupported_method_handling' => 'manual_exception',
            'whatsapp_alerts_enabled' => true,
            'email_alerts_enabled' => true,
        ])->assertUnprocessable();
    }

    public function test_duplicate_prevention_cannot_be_disabled(): void
    {
        $this->signInAdmin();

        $this->putJson('/api/v1/admin/career-agent/policy', [
            'minimum_match_score' => 80,
            'minimum_employer_verification' => 'verified_or_sufficiently_evidenced',
            'maximum_applications_per_day' => 10,
            'duplicate_prevention_enabled' => false,
            'automatic_cv_selection_enabled' => true,
            'automatic_cover_letter_generation_enabled' => true,
            'automatic_submission_enabled' => true,
            'sensitive_question_handling' => 'manual_exception',
            'unsupported_method_handling' => 'manual_exception',
            'whatsapp_alerts_enabled' => true,
            'email_alerts_enabled' => true,
        ])->assertUnprocessable();
    }

    public function test_pause_and_emergency_stop_are_audited(): void
    {
        $admin = $this->signInAdmin();

        $this->patchJson('/api/v1/admin/career-agent/controls', [
            'is_paused' => true,
            'emergency_stop' => true,
        ])
            ->assertOk()
            ->assertJsonPath('controls.is_paused', true)
            ->assertJsonPath('controls.emergency_stop', true);

        $this->assertDatabaseHas('career_agent_audit_events', [
            'event_type' => 'controls_updated',
            'actor_user_id' => $admin->id,
        ]);
        $this->assertSame(1, CareerAgentAuditEvent::query()
            ->where('event_type', 'controls_updated')
            ->count());
    }

    private function signInAdmin(): User
    {
        $admin = User::factory()->create(['is_admin' => true]);
        $admin->forceFill([
            'two_factor_secret' => 'feature-test-secret',
            'two_factor_confirmed_at' => now(),
        ])->save();
        $this->actingAs($admin);
        $this->withSession(['admin_mfa_verified_at' => now()->timestamp]);

        return $admin;
    }
}
