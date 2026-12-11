<?php

namespace Tests\Feature;

use App\Models\CareerAgentControl;
use App\Models\CareerAgentProfileSkill;
use App\Models\CareerAgentSource;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\Http;
use Tests\TestCase;

class CareerAgentScheduledSyncTest extends TestCase
{
    use RefreshDatabase;

    public function test_scheduled_sync_imports_jobs_and_refreshes_match_scores_without_duplicates(): void
    {
        $source = $this->createSource();
        CareerAgentProfileSkill::query()->create([
            'skill' => 'Laravel',
            'evidence_note' => 'CV, Skills section.',
            'is_verified' => true,
        ]);
        Http::fake([
            'boards-api.greenhouse.io/*' => Http::response([
                'jobs' => [[
                    'id' => 417,
                    'title' => 'Laravel Engineer',
                    'absolute_url' => 'https://boards.greenhouse.io/example/jobs/417',
                    'content' => '<p>Build reliable software.</p>',
                ]],
            ]),
        ]);

        $this->artisan('career-agent:sync-sources')->assertSuccessful();
        $this->artisan('career-agent:sync-sources')->assertSuccessful();

        $this->assertDatabaseCount('career_agent_jobs', 1);
        $this->assertDatabaseCount('career_agent_job_evaluations', 1);
        $this->assertDatabaseHas('career_agent_job_evaluations', [
            'job_id' => 1,
            'score' => 100,
            'submission_state' => 'dry_run_only',
            'created_by' => null,
        ]);
        $this->assertDatabaseHas('career_agent_audit_events', [
            'event_type' => 'job_dry_run_evaluated',
            'actor_user_id' => null,
        ]);
        $this->assertSame('healthy', $source->fresh()->health_status);
        Http::assertSentCount(2);
    }

    public function test_scheduled_sync_does_nothing_while_the_agent_is_paused(): void
    {
        $this->createSource();
        CareerAgentControl::query()->findOrFail(1)->update(['is_paused' => true]);
        Http::fake();

        $this->artisan('career-agent:sync-sources')->assertSuccessful();

        Http::assertNothingSent();
        $this->assertDatabaseCount('career_agent_jobs', 0);
    }

    public function test_scheduled_sync_reports_source_errors_without_marking_them_healthy(): void
    {
        $source = $this->createSource();
        Http::fake([
            'boards-api.greenhouse.io/*' => Http::response(['error' => 'not found'], 404),
        ]);

        $this->artisan('career-agent:sync-sources')->assertFailed();

        $this->assertSame('error', $source->fresh()->health_status);
        $this->assertDatabaseHas('career_agent_sources', [
            'id' => $source->id,
            'last_sync_error' => 'http_404',
        ]);
        $this->assertDatabaseMissing('career_agent_sources', [
            'id' => $source->id,
            'health_status' => 'healthy',
        ]);
    }

    private function createSource(): CareerAgentSource
    {
        return CareerAgentSource::query()->create([
            'provider' => 'greenhouse',
            'company_name' => 'Example Company',
            'board_token' => 'example-board',
        ]);
    }
}
