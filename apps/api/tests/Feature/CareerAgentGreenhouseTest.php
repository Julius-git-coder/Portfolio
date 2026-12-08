<?php

namespace Tests\Feature;

use App\Models\CareerAgentSource;
use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\Http;
use Tests\TestCase;

class CareerAgentGreenhouseTest extends TestCase
{
    use RefreshDatabase;

    public function test_greenhouse_source_management_requires_an_admin_session(): void
    {
        $this->getJson('/api/v1/admin/career-agent/sources')->assertUnauthorized();
        $this->postJson('/api/v1/admin/career-agent/sources', [])->assertUnauthorized();
        $this->getJson('/api/v1/admin/career-agent/jobs')->assertUnauthorized();
    }

    public function test_admin_can_register_a_greenhouse_board_without_returning_its_token(): void
    {
        $admin = $this->signInAdmin();

        $this->postJson('/api/v1/admin/career-agent/sources', [
            'company_name' => 'Example Company',
            'board_token' => 'example-board',
            'permission_notes' => 'Public company career page.',
        ])
            ->assertCreated()
            ->assertJsonPath('source.provider', 'greenhouse')
            ->assertJsonPath('source.company_name', 'Example Company')
            ->assertJsonMissingPath('source.board_token');

        $this->assertDatabaseHas('career_agent_sources', [
            'company_name' => 'Example Company',
            'board_token' => 'example-board',
        ]);
        $this->assertDatabaseHas('career_agent_audit_events', [
            'event_type' => 'job_source_added',
            'actor_user_id' => $admin->id,
        ]);
    }

    public function test_board_token_must_be_a_token_not_an_arbitrary_url(): void
    {
        $this->signInAdmin();

        $this->postJson('/api/v1/admin/career-agent/sources', [
            'company_name' => 'Example Company',
            'board_token' => 'https://attacker.example/path',
        ])->assertUnprocessable()
            ->assertJsonValidationErrors('board_token');
    }

    public function test_sync_imports_greenhouse_listings_as_plain_text_and_audits_the_result(): void
    {
        $admin = $this->signInAdmin();
        $source = $this->createSource();
        Http::fake([
            'https://boards-api.greenhouse.io/v1/boards/example-board/jobs?content=true' => Http::response([
                'jobs' => [
                    [
                        'id' => 417,
                        'title' => 'Software Engineer',
                        'absolute_url' => 'https://boards.greenhouse.io/example/jobs/417',
                        'location' => ['name' => 'Accra, Ghana'],
                        'content' => '<p>Build reliable software &amp; systems.</p>',
                        'departments' => [['name' => 'Engineering']],
                        'offices' => [['name' => 'Accra']],
                        'updated_at' => '2026-12-01T10:00:00Z',
                    ],
                    [
                        'id' => 418,
                        'title' => 'Unsafe link',
                        'absolute_url' => 'javascript:alert(1)',
                    ],
                ],
            ]),
        ]);

        $this->postJson("/api/v1/admin/career-agent/sources/{$source->id}/sync")
            ->assertOk()
            ->assertJsonPath('result.synced', 1)
            ->assertJsonPath('result.skipped', 1)
            ->assertJsonPath('result.pagination', 'single_response')
            ->assertJsonPath('source.health_status', 'healthy');

        $this->assertDatabaseHas('career_agent_jobs', [
            'source_id' => $source->id,
            'provider_job_id' => '417',
            'title' => 'Software Engineer',
            'location' => 'Accra, Ghana',
            'content_text' => 'Build reliable software & systems.',
        ]);
        $this->assertDatabaseMissing('career_agent_jobs', ['provider_job_id' => '418']);
        $this->assertDatabaseHas('career_agent_audit_events', [
            'event_type' => 'job_source_synced',
            'actor_user_id' => $admin->id,
        ]);
        Http::assertSent(fn ($request): bool => $request->url() ===
            'https://boards-api.greenhouse.io/v1/boards/example-board/jobs?content=true');
    }

    public function test_sync_failure_is_not_reported_as_success(): void
    {
        $this->signInAdmin();
        $source = $this->createSource();
        Http::fake([
            'boards-api.greenhouse.io/*' => Http::response(['error' => 'not found'], 404),
        ]);

        $this->postJson("/api/v1/admin/career-agent/sources/{$source->id}/sync")
            ->assertStatus(502)
            ->assertJsonPath('reason', 'http_404');

        $this->assertDatabaseHas('career_agent_sources', [
            'id' => $source->id,
            'health_status' => 'error',
            'last_sync_error' => 'http_404',
        ]);
        $this->assertDatabaseHas('career_agent_audit_events', [
            'event_type' => 'job_source_sync_failed',
        ]);
        $this->assertDatabaseCount('career_agent_jobs', 0);
    }

    public function test_rate_limit_with_a_long_retry_after_fails_without_retrying_early(): void
    {
        $this->signInAdmin();
        $source = $this->createSource();
        Http::fake([
            'boards-api.greenhouse.io/*' => Http::response([], 429, ['Retry-After' => '60']),
        ]);

        $this->postJson("/api/v1/admin/career-agent/sources/{$source->id}/sync")
            ->assertStatus(502)
            ->assertJsonPath('reason', 'rate_limited_retry_later');

        Http::assertSentCount(1);
    }

    public function test_repeated_syncs_update_the_existing_listing_instead_of_duplicating_it(): void
    {
        $this->signInAdmin();
        $source = $this->createSource();
        Http::fake([
            'boards-api.greenhouse.io/*' => Http::response([
                'jobs' => [[
                    'id' => 417,
                    'title' => 'Software Engineer',
                    'absolute_url' => 'https://boards.greenhouse.io/example/jobs/417',
                ]],
            ]),
        ]);

        $this->postJson("/api/v1/admin/career-agent/sources/{$source->id}/sync")->assertOk();
        $this->postJson("/api/v1/admin/career-agent/sources/{$source->id}/sync")->assertOk();

        $this->assertDatabaseCount('career_agent_jobs', 1);
        $this->assertDatabaseHas('career_agent_jobs', [
            'source_id' => $source->id,
            'provider_job_id' => '417',
            'title' => 'Software Engineer',
        ]);
    }

    public function test_disabled_source_cannot_be_synchronized(): void
    {
        $this->signInAdmin();
        $source = $this->createSource(['is_enabled' => false]);
        Http::fake();

        $this->postJson("/api/v1/admin/career-agent/sources/{$source->id}/sync")
            ->assertStatus(409);

        Http::assertNothingSent();
    }

    public function test_job_feed_is_paginated_for_the_admin_dashboard(): void
    {
        $this->signInAdmin();
        $source = $this->createSource();
        $source->jobs()->create([
            'provider_job_id' => '417',
            'title' => 'Software Engineer',
            'absolute_url' => 'https://boards.greenhouse.io/example/jobs/417',
            'synced_at' => now(),
        ]);

        $this->getJson('/api/v1/admin/career-agent/jobs?source_id='.$source->id)
            ->assertOk()
            ->assertJsonPath('data.0.company_name', 'Example Company')
            ->assertJsonPath('data.0.title', 'Software Engineer')
            ->assertJsonPath('current_page', 1)
            ->assertJsonPath('per_page', 20);
    }

    private function createSource(array $attributes = []): CareerAgentSource
    {
        return CareerAgentSource::query()->create([
            'provider' => 'greenhouse',
            'company_name' => 'Example Company',
            'board_token' => 'example-board',
            ...$attributes,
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
