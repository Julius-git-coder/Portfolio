<?php

namespace Tests\Feature;

use App\Models\CareerAgentJob;
use App\Models\CareerAgentProfileSkill;
use App\Models\CareerAgentSource;
use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Tests\TestCase;

class CareerAgentMatchTest extends TestCase
{
    use RefreshDatabase;

    public function test_profile_skills_and_job_evaluation_require_an_admin_session(): void
    {
        $job = $this->createJob();

        $this->getJson('/api/v1/admin/career-agent/profile/skills')->assertUnauthorized();
        $this->postJson('/api/v1/admin/career-agent/jobs/'.$job->id.'/evaluate')->assertUnauthorized();
    }

    public function test_new_skill_is_unverified_and_does_not_affect_a_dry_run_score(): void
    {
        $this->signInAdmin();
        $job = $this->createJob(['title' => 'PHP developer']);
        $skill = $this->postJson('/api/v1/admin/career-agent/profile/skills', [
            'skill' => 'PHP',
            'evidence_note' => 'CV, Skills section.',
        ])
            ->assertCreated()
            ->assertJsonPath('skill.is_verified', false)
            ->json('skill');

        $this->postJson('/api/v1/admin/career-agent/jobs/'.$job->id.'/evaluate')
            ->assertOk()
            ->assertJsonPath('evaluation.score', null)
            ->assertJsonPath('evaluation.outcome', 'profile_incomplete')
            ->assertJsonPath('evaluation.submission_state', 'dry_run_only')
            ->assertJsonPath('evaluation.profile_skills_snapshot', [])
            ->assertJsonCount(3, 'submission_blockers');

        $this->assertDatabaseHas('career_agent_profile_skills', [
            'id' => $skill['id'],
            'is_verified' => false,
        ]);
        $this->assertDatabaseHas('career_agent_job_evaluations', [
            'job_id' => $job->id,
            'outcome' => 'profile_incomplete',
            'submission_state' => 'dry_run_only',
        ]);
    }

    public function test_skill_requires_evidence_to_be_verified_and_only_verified_skills_match(): void
    {
        $admin = $this->signInAdmin();
        $job = $this->createJob([
            'title' => 'PHP engineer',
            'content_text' => 'Laravel experience required.',
        ]);
        $php = $this->createSkill('PHP', true, 'CV, Skills section.');
        $laravel = $this->createSkill('Laravel', false, 'CV, Projects section.');

        $this->patchJson('/api/v1/admin/career-agent/profile/skills/'.$laravel->id, [
            'is_verified' => true,
            'evidence_note' => '',
        ])->assertUnprocessable()
            ->assertJsonValidationErrors('evidence_note');

        $this->patchJson('/api/v1/admin/career-agent/profile/skills/'.$laravel->id, [
            'is_verified' => true,
            'evidence_note' => 'CV, Projects section.',
        ])->assertOk()
            ->assertJsonPath('skill.is_verified', true);

        $response = $this->postJson('/api/v1/admin/career-agent/jobs/'.$job->id.'/evaluate')
            ->assertOk()
            ->assertJsonPath('evaluation.score', 100)
            ->assertJsonPath('evaluation.outcome', 'meets_minimum_match_score')
            ->assertJsonPath('evaluation.submission_state', 'dry_run_only')
            ->assertJsonPath('evaluation.matched_evidence.0.skill', 'PHP')
            ->assertJsonPath('evaluation.matched_evidence.0.found_in.0', 'title')
            ->assertJsonPath('evaluation.matched_evidence.1.skill', 'Laravel')
            ->assertJsonPath('evaluation.matched_evidence.1.found_in.0', 'description');

        $this->assertSame(['PHP', 'Laravel'], $response->json('evaluation.profile_skills_snapshot'));
        $this->assertDatabaseHas('career_agent_profile_skills', [
            'id' => $laravel->id,
            'verified_by' => $admin->id,
        ]);
        $this->assertDatabaseHas('career_agent_audit_events', [
            'event_type' => 'profile_skill_verified',
            'actor_user_id' => $admin->id,
        ]);
        $this->assertDatabaseHas('career_agent_audit_events', [
            'event_type' => 'job_dry_run_evaluated',
            'actor_user_id' => $admin->id,
            'policy_version' => 1,
        ]);
    }

    public function test_job_feed_includes_the_latest_dry_run_evaluation(): void
    {
        $this->signInAdmin();
        $job = $this->createJob(['title' => 'PHP developer']);
        $this->createSkill('PHP', true, 'CV, Skills section.');

        $this->postJson('/api/v1/admin/career-agent/jobs/'.$job->id.'/evaluate')->assertOk();

        $this->getJson('/api/v1/admin/career-agent/jobs')
            ->assertOk()
            ->assertJsonPath('data.0.evaluation.score', 100)
            ->assertJsonPath('data.0.evaluation.submission_state', 'dry_run_only');
    }

    public function test_job_feed_marks_evaluations_stale_when_listing_content_changes(): void
    {
        $this->signInAdmin();
        $job = $this->createJob(['title' => 'PHP developer']);
        $this->createSkill('PHP', true, 'CV, Skills section.');
        $this->postJson('/api/v1/admin/career-agent/jobs/'.$job->id.'/evaluate')->assertOk();

        $this->getJson('/api/v1/admin/career-agent/jobs')
            ->assertOk()
            ->assertJsonPath('data.0.evaluation.is_stale', false);

        $job->update(['title' => 'Backend engineer']);

        $this->getJson('/api/v1/admin/career-agent/jobs')
            ->assertOk()
            ->assertJsonPath('data.0.evaluation.is_stale', true);
    }

    public function test_job_feed_marks_evaluations_stale_when_verified_profile_changes(): void
    {
        $this->signInAdmin();
        $job = $this->createJob(['title' => 'PHP developer']);
        $this->createSkill('PHP', true, 'CV, Skills section.');
        $this->postJson('/api/v1/admin/career-agent/jobs/'.$job->id.'/evaluate')->assertOk();

        $this->createSkill('Laravel', true, 'CV, Projects section.');

        $this->getJson('/api/v1/admin/career-agent/jobs')
            ->assertOk()
            ->assertJsonPath('data.0.evaluation.is_stale', true);
    }

    public function test_profile_rejects_case_insensitive_duplicate_skills(): void
    {
        $this->signInAdmin();
        $this->createSkill('PHP', false, 'CV, Skills section.');

        $this->postJson('/api/v1/admin/career-agent/profile/skills', [
            'skill' => 'php',
            'evidence_note' => 'CV, Skills section.',
        ])->assertUnprocessable()
            ->assertJsonValidationErrors('skill');
    }

    private function createJob(array $attributes = []): CareerAgentJob
    {
        $source = CareerAgentSource::query()->create([
            'provider' => 'greenhouse',
            'company_name' => 'Example Company',
            'board_token' => 'example-board',
        ]);

        return $source->jobs()->create([
            'provider_job_id' => 'job-'.fake()->unique()->numerify('#####'),
            'title' => 'Engineer',
            'absolute_url' => 'https://boards.greenhouse.io/example/jobs/417',
            'content_text' => '',
            'departments' => [],
            'offices' => [],
            'synced_at' => now(),
            ...$attributes,
        ]);
    }

    private function createSkill(string $skill, bool $isVerified, string $evidenceNote): CareerAgentProfileSkill
    {
        return CareerAgentProfileSkill::query()->create([
            'skill' => $skill,
            'is_verified' => $isVerified,
            'evidence_note' => $evidenceNote,
            'verified_at' => $isVerified ? now() : null,
        ]);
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
