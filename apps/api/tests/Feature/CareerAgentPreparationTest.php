<?php

namespace Tests\Feature;

use App\Jobs\ProcessCareerAgentPreparationRun;
use App\Models\CareerAgentAuditEvent;
use App\Models\CareerAgentControl;
use App\Models\CareerAgentJob;
use App\Models\CareerAgentPreparationRun;
use App\Models\CareerAgentProfileFact;
use App\Models\CareerAgentProfileSkill;
use App\Models\CareerAgentSource;
use App\Models\User;
use App\Services\CareerAgent\CareerAgentPreparationService;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Http\Client\Request as ClientRequest;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Http;
use Illuminate\Support\Facades\Queue;
use Tests\TestCase;

class CareerAgentPreparationTest extends TestCase
{
    use RefreshDatabase;

    protected function setUp(): void
    {
        parent::setUp();

        config([
            'career_agent.preparation.worker_url' => 'https://worker.example.test/prepare',
            'career_agent.preparation.worker_token' => str_repeat('t', 40),
        ]);
    }

    public function test_preparation_run_queues_only_verified_profile_ids_and_audits_without_profile_text(): void
    {
        Queue::fake();
        $admin = $this->signInAdmin();
        $job = $this->createJob();
        $verifiedFact = $this->createFact($admin, 'Verified project fact.', true);
        $this->createFact($admin, 'Unverified project fact.', false);
        $verifiedSkill = $this->createSkill($admin, 'TypeScript', true);
        $this->createSkill($admin, 'Unverified skill', false);

        $response = $this->postJson("/api/v1/admin/career-agent/jobs/{$job->id}/preparation-runs")
            ->assertAccepted()
            ->assertHeader('Cache-Control', 'no-store, private')
            ->assertJsonPath('run.status', 'queued')
            ->assertJsonPath('run.review_status', null);

        $run = CareerAgentPreparationRun::query()->findOrFail($response->json('run.id'));
        $this->assertSame([$verifiedFact->id], $run->profile_fact_ids);
        $this->assertSame([$verifiedSkill->id], $run->profile_skill_ids);
        $this->assertSame(CareerAgentPreparationRun::STATUS_QUEUED, $run->status);
        $this->assertDatabaseHas('career_agent_audit_events', [
            'event_type' => 'agent_preparation_requested',
            'actor_user_id' => $admin->id,
        ]);

        $auditState = CareerAgentAuditEvent::query()
            ->where('event_type', 'agent_preparation_requested')
            ->firstOrFail()
            ->new_state;
        $this->assertArrayNotHasKey('fact', $auditState);
        $this->assertStringNotContainsString(
            'Verified project fact.',
            DB::table('career_agent_audit_events')->where('event_type', 'agent_preparation_requested')->value('new_state'),
        );

        Queue::assertPushed(ProcessCareerAgentPreparationRun::class, fn (ProcessCareerAgentPreparationRun $queued): bool => (
            $queued->runId === $run->id
        ));
        Queue::assertPushedOn('career-agent', ProcessCareerAgentPreparationRun::class);
    }

    public function test_preparation_requires_mfa_verified_admin_and_a_configured_worker(): void
    {
        $this->signInAdmin();
        $job = $this->createJob();
        config(['career_agent.preparation.worker_token' => null]);
        $this->postJson("/api/v1/admin/career-agent/jobs/{$job->id}/preparation-runs")
            ->assertStatus(503);

        $this->assertDatabaseCount('career_agent_preparation_runs', 0);
    }

    public function test_preparation_endpoints_require_mfa_for_authenticated_admins(): void
    {
        $admin = User::factory()->create(['is_admin' => true]);
        $admin->forceFill([
            'two_factor_secret' => 'feature-test-secret',
            'two_factor_confirmed_at' => now(),
        ])->save();
        $this->actingAs($admin);

        $job = $this->createJob();
        $run = CareerAgentPreparationRun::query()->create([
            'job_id' => $job->id,
            'requested_by' => $admin->id,
            'status' => CareerAgentPreparationRun::STATUS_COMPLETED,
            'profile_fact_ids' => [1],
            'profile_skill_ids' => [],
            'result' => $this->validResult(1, null),
            'review_status' => 'pending',
            'expires_at' => now()->addDay(),
        ]);

        $this->postJson("/api/v1/admin/career-agent/jobs/{$job->id}/preparation-runs")
            ->assertStatus(428);
        $this->getJson("/api/v1/admin/career-agent/preparation-runs/{$run->id}")
            ->assertStatus(428);
        $this->postJson("/api/v1/admin/career-agent/preparation-runs/{$run->id}/review", [
            'review_status' => 'accepted',
        ])->assertStatus(428);
    }

    public function test_preparation_requires_verified_profile_evidence_and_respects_pause_and_emergency_stop(): void
    {
        $this->signInAdmin();
        $job = $this->createJob();

        $this->postJson("/api/v1/admin/career-agent/jobs/{$job->id}/preparation-runs")
            ->assertUnprocessable()
            ->assertJsonPath('message', 'Add at least one manually verified profile fact or skill before AI preparation.');

        CareerAgentControl::query()->whereKey(1)->update(['is_paused' => true]);
        $this->createSkill(User::query()->firstOrFail(), 'Verified skill', true);
        $this->postJson("/api/v1/admin/career-agent/jobs/{$job->id}/preparation-runs")
            ->assertConflict();

        CareerAgentControl::query()->whereKey(1)->update(['is_paused' => false, 'emergency_stop' => true]);
        $this->postJson("/api/v1/admin/career-agent/jobs/{$job->id}/preparation-runs")
            ->assertConflict();
        $this->assertDatabaseCount('career_agent_preparation_runs', 0);
    }

    public function test_queued_preparation_stops_if_its_source_is_disabled_before_processing(): void
    {
        $admin = $this->signInAdmin();
        $job = $this->createJob();
        $this->createSkill($admin, 'Verified skill', true);
        $this->withSession(['admin_mfa_verified_at' => now()->timestamp]);
        Queue::fake();

        $this->postJson("/api/v1/admin/career-agent/jobs/{$job->id}/preparation-runs")
            ->assertAccepted();
        $run = CareerAgentPreparationRun::query()->latest('id')->firstOrFail();
        $job->source()->update(['is_enabled' => false]);
        Http::fake();

        app(CareerAgentPreparationService::class)->process($run->id);

        $this->assertSame(CareerAgentPreparationRun::STATUS_FAILED, $run->fresh()->status);
        $this->assertSame('source_disabled', $run->fresh()->error_code);
        Http::assertNothingSent();
    }

    public function test_worker_receives_only_current_verified_facts_and_returns_an_encrypted_reviewable_draft(): void
    {
        $admin = $this->signInAdmin();
        $job = $this->createJob();
        $fact = $this->createFact($admin, 'Built a synthetic scheduling tool.', true);
        $this->createFact($admin, 'Unverified fact that must not leave the API.', false);
        $skill = $this->createSkill($admin, 'TypeScript', true);
        $this->createSkill($admin, 'Unverified skill', false);
        $this->withSession(['admin_mfa_verified_at' => now()->timestamp]);
        Queue::fake();

        $this->postJson("/api/v1/admin/career-agent/jobs/{$job->id}/preparation-runs")
            ->assertAccepted();
        $run = CareerAgentPreparationRun::query()->latest('id')->firstOrFail();
        Http::fake([
            'worker.example.test/prepare' => Http::response([
                'model' => 'openai/gpt-oss-20b',
                'result' => $this->validResult($fact->id, $skill->id),
            ]),
        ]);

        app(CareerAgentPreparationService::class)->process($run->id);
        Http::assertSent(function (ClientRequest $request) use ($fact, $skill): bool {
            $this->assertSame('Bearer '.str_repeat('t', 40), $request->header('Authorization')[0]);
            $this->assertSame(['run_id', 'job', 'verified_profile'], array_keys($request->data()));
            $this->assertSame([$fact->id], array_column($request['verified_profile']['facts'], 'id'));
            $this->assertSame([$skill->id], array_column($request['verified_profile']['skills'], 'id'));
            $this->assertStringNotContainsString('Unverified', json_encode($request->data(), JSON_THROW_ON_ERROR));
            $this->assertArrayNotHasKey('cv_text', $request->data());

            return true;
        });

        $run->refresh();
        $this->assertSame(CareerAgentPreparationRun::STATUS_COMPLETED, $run->status, 'Error code: '.$run->error_code);
        $this->assertSame('pending', $run->review_status);
        $this->assertSame('openai/gpt-oss-20b', $run->model);
        $this->assertSame([
            ...$this->validResult($fact->id, $skill->id),
            'requirement_assessment' => [
                'score' => 100,
                'required_count' => 1,
                'preferred_count' => 0,
                'unspecified_count' => 0,
                'met_count' => 1,
                'partial_count' => 0,
                'not_proven_count' => 0,
            ],
        ], $run->result);
        $this->assertNotSame(
            json_encode($this->validResult($fact->id, $skill->id), JSON_THROW_ON_ERROR),
            DB::table('career_agent_preparation_runs')->where('id', $run->id)->value('result'),
        );
        $this->assertDatabaseHas('career_agent_audit_events', [
            'event_type' => 'agent_preparation_completed',
        ]);
    }

    public function test_preparation_accepts_more_than_one_hundred_verified_skills(): void
    {
        $admin = $this->signInAdmin();
        $job = $this->createJob();
        for ($index = 1; $index <= 111; $index++) {
            $this->createSkill($admin, "Verified skill {$index}", true);
        }
        Queue::fake();

        $response = $this->postJson("/api/v1/admin/career-agent/jobs/{$job->id}/preparation-runs")
            ->assertAccepted()
            ->assertJsonPath('run.status', 'queued');

        $run = CareerAgentPreparationRun::query()->findOrFail($response->json('run.id'));
        $this->assertCount(111, $run->profile_skill_ids);
        Queue::assertPushed(ProcessCareerAgentPreparationRun::class);
    }

    public function test_worker_requirement_quotes_must_exist_in_the_job_description(): void
    {
        $admin = $this->signInAdmin();
        $job = $this->createJob();
        $fact = $this->createFact($admin, 'Verified project fact.', true);
        Queue::fake();
        $this->postJson("/api/v1/admin/career-agent/jobs/{$job->id}/preparation-runs")
            ->assertAccepted();
        $run = CareerAgentPreparationRun::query()->latest('id')->firstOrFail();
        $invalidResult = $this->validResult($fact->id, null);
        $invalidResult['requirements'][0]['evidence_quote'] = 'Five years of Go experience.';
        Http::fake([
            'worker.example.test/prepare' => Http::response([
                'model' => 'test-model',
                'result' => $invalidResult,
            ]),
        ]);

        app(CareerAgentPreparationService::class)->process($run->id);

        $this->assertSame(CareerAgentPreparationRun::STATUS_FAILED, $run->fresh()->status);
        $this->assertSame('invalid_model_output', $run->fresh()->error_code);
        $this->assertNull($run->fresh()->result);
    }

    public function test_requirement_coverage_is_returned_as_review_only_estimate(): void
    {
        $admin = $this->signInAdmin();
        $job = $this->createJob();
        $fact = $this->createFact($admin, 'Verified project fact.', true);
        $skill = $this->createSkill($admin, 'TypeScript', true);
        Queue::fake();
        $this->postJson("/api/v1/admin/career-agent/jobs/{$job->id}/preparation-runs")
            ->assertAccepted();
        $run = CareerAgentPreparationRun::query()->latest('id')->firstOrFail();
        Http::fake([
            'worker.example.test/prepare' => Http::response([
                'model' => 'test-model',
                'result' => [
                    ...$this->validResult($fact->id, $skill->id),
                    'requirements' => [
                        [
                            'requirement' => 'Build reliable software with TypeScript.',
                            'priority' => 'required',
                            'evidence_quote' => 'Build reliable software with TypeScript.',
                            'assessment' => 'met',
                            'fact_ids' => [],
                            'skill_ids' => [$skill->id],
                        ],
                        [
                            'requirement' => 'Work remotely.',
                            'priority' => 'preferred',
                            'evidence_quote' => 'Build reliable software with TypeScript.',
                            'assessment' => 'not_proven',
                            'fact_ids' => [],
                            'skill_ids' => [],
                        ],
                    ],
                ],
            ]),
        ]);

        app(CareerAgentPreparationService::class)->process($run->id);

        $this->assertSame(CareerAgentPreparationRun::STATUS_COMPLETED, $run->fresh()->status);
        $this->assertSame(67, $run->fresh()->result['requirement_assessment']['score']);
        $this->assertSame(1, $run->fresh()->result['requirement_assessment']['met_count']);
        $this->assertSame(1, $run->fresh()->result['requirement_assessment']['not_proven_count']);
        $this->assertSame('pending', $run->fresh()->review_status);
    }

    public function test_worker_payload_redacts_contact_details_from_job_and_verified_profile_text(): void
    {
        $admin = $this->signInAdmin();
        $job = $this->createJob();
        $job->update([
            'content_text' => 'Build reliable software with TypeScript. Contact talent@example.test at +1 (555) 010-1234 or 12 Main Street.',
        ]);
        $fact = $this->createFact(
            $admin,
            'Delivered the project. Contact me at candidate@example.test, +1 (555) 010-1234, 12 Main Street.',
            true,
        );
        $this->withSession(['admin_mfa_verified_at' => now()->timestamp]);
        Queue::fake();

        $this->postJson("/api/v1/admin/career-agent/jobs/{$job->id}/preparation-runs")
            ->assertAccepted();
        $run = CareerAgentPreparationRun::query()->latest('id')->firstOrFail();
        Http::fake([
            'worker.example.test/prepare' => Http::response([
                'model' => 'test-model',
                'result' => $this->validResult($fact->id, null),
            ]),
        ]);

        app(CareerAgentPreparationService::class)->process($run->id);

        Http::assertSent(function (ClientRequest $request): bool {
            $payload = json_encode($request->data(), JSON_THROW_ON_ERROR);
            $this->assertStringNotContainsString('@example.test', $payload);
            $this->assertStringNotContainsString('555', $payload);
            $this->assertStringNotContainsString('Main Street', $payload);
            $this->assertStringContainsString('[redacted]', $payload);

            return true;
        });
        $this->assertSame(CareerAgentPreparationRun::STATUS_COMPLETED, $run->fresh()->status);
    }

    public function test_rejects_invalid_worker_evidence_and_reports_unconfigured_model_explicitly(): void
    {
        $admin = $this->signInAdmin();
        $job = $this->createJob();
        $fact = $this->createFact($admin, 'Verified project fact.', true);
        $this->withSession(['admin_mfa_verified_at' => now()->timestamp]);
        Queue::fake();

        $this->postJson("/api/v1/admin/career-agent/jobs/{$job->id}/preparation-runs")
            ->assertAccepted();
        $run = CareerAgentPreparationRun::query()->latest('id')->firstOrFail();
        Http::fake([
            'worker.example.test/prepare' => Http::sequence()
                ->push([
                    'model' => 'test-model',
                    'result' => $this->validResult(999, 987),
                ])
                ->push(['error' => 'model_not_configured'], 503)
                ->push(['error' => 'worker_not_configured'], 503)
                ->push(['error' => 'invalid_model_output'], 502),
        ]);
        app(CareerAgentPreparationService::class)->process($run->id);
        $this->assertSame('invalid_model_output', $run->fresh()->error_code);
        $this->assertNull($run->fresh()->result);

        $this->postJson("/api/v1/admin/career-agent/jobs/{$job->id}/preparation-runs")
            ->assertAccepted();
        $unconfiguredRun = CareerAgentPreparationRun::query()->latest('id')->firstOrFail();
        app(CareerAgentPreparationService::class)->process($unconfiguredRun->id);
        $this->assertSame('model_not_configured', $unconfiguredRun->fresh()->error_code);

        $this->postJson("/api/v1/admin/career-agent/jobs/{$job->id}/preparation-runs")
            ->assertAccepted();
        $workerUnconfiguredRun = CareerAgentPreparationRun::query()->latest('id')->firstOrFail();
        app(CareerAgentPreparationService::class)->process($workerUnconfiguredRun->id);
        $this->assertSame('worker_not_configured', $workerUnconfiguredRun->fresh()->error_code);

        $this->postJson("/api/v1/admin/career-agent/jobs/{$job->id}/preparation-runs")
            ->assertAccepted();
        $invalidOutputRun = CareerAgentPreparationRun::query()->latest('id')->firstOrFail();
        app(CareerAgentPreparationService::class)->process($invalidOutputRun->id);
        $this->assertSame('invalid_model_output', $invalidOutputRun->fresh()->error_code);
        $this->assertSame('Verified project fact.', $fact->fact);
    }

    public function test_provider_rate_limits_are_reported_with_retry_guidance(): void
    {
        $admin = $this->signInAdmin();
        $job = $this->createJob();
        $this->createFact($admin, 'Verified project fact.', true);
        $this->withSession(['admin_mfa_verified_at' => now()->timestamp]);
        Queue::fake();

        $this->postJson("/api/v1/admin/career-agent/jobs/{$job->id}/preparation-runs")
            ->assertAccepted();
        $run = CareerAgentPreparationRun::query()->latest('id')->firstOrFail();
        Http::fake([
            'worker.example.test/prepare' => Http::response([
                'error' => 'model_rate_limited',
            ], 502),
        ]);

        app(CareerAgentPreparationService::class)->process($run->id);

        $this->assertSame('model_rate_limited', $run->fresh()->error_code);
        $this->getJson("/api/v1/admin/career-agent/preparation-runs/{$run->id}")
            ->assertOk()
            ->assertJsonPath(
                'run.error_message',
                'Groq rate-limited this request. Wait for the provider limit window to reset before retrying; repeated failures may require a higher account limit.',
            );
    }

    public function test_provider_schema_validation_failures_are_reported_after_retry(): void
    {
        $admin = $this->signInAdmin();
        $job = $this->createJob();
        $this->createFact($admin, 'Verified project fact.', true);
        $this->withSession(['admin_mfa_verified_at' => now()->timestamp]);
        Queue::fake();

        $this->postJson("/api/v1/admin/career-agent/jobs/{$job->id}/preparation-runs")
            ->assertAccepted();
        $run = CareerAgentPreparationRun::query()->latest('id')->firstOrFail();
        Http::fake([
            'worker.example.test/prepare' => Http::response([
                'error' => 'model_schema_validation_failed',
            ], 502),
        ]);

        app(CareerAgentPreparationService::class)->process($run->id);

        $this->assertSame('model_schema_validation_failed', $run->fresh()->error_code);
        $this->getJson("/api/v1/admin/career-agent/preparation-runs/{$run->id}")
            ->assertOk()
            ->assertJsonPath(
                'run.error_message',
                'Groq could not validate the structured response. No draft was saved; try again, and contact support if it repeats.',
            );
    }

    public function test_review_marks_draft_without_submitting_and_rejects_stale_acceptance(): void
    {
        $admin = $this->signInAdmin();
        $job = $this->createJob();
        $fact = $this->createFact($admin, 'Verified project fact.', true);
        $skill = $this->createSkill($admin, 'TypeScript', true);
        $this->withSession(['admin_mfa_verified_at' => now()->timestamp]);
        Queue::fake();

        $this->postJson("/api/v1/admin/career-agent/jobs/{$job->id}/preparation-runs")
            ->assertAccepted();
        $run = CareerAgentPreparationRun::query()->latest('id')->firstOrFail();
        Http::fake([
            'worker.example.test/prepare' => Http::response([
                'model' => 'test-model',
                'result' => $this->validResult($fact->id, $skill->id),
            ]),
        ]);
        app(CareerAgentPreparationService::class)->process($run->id);
        $this->assertSame(
            CareerAgentPreparationRun::STATUS_COMPLETED,
            $run->fresh()->status,
            'Error code: '.$run->fresh()->error_code,
        );

        CareerAgentJob::query()->whereKey($job->id)->update(['title' => 'Changed role title']);
        $this->postJson("/api/v1/admin/career-agent/preparation-runs/{$run->id}/review", [
            'review_status' => 'accepted',
        ])->assertConflict();

        $this->postJson("/api/v1/admin/career-agent/preparation-runs/{$run->id}/review", [
            'review_status' => 'rejected',
        ])->assertOk()
            ->assertJsonPath('run.review_status', 'rejected')
            ->assertJsonPath('run.is_stale', true);
        $this->assertDatabaseHas('career_agent_audit_events', [
            'event_type' => 'agent_preparation_reviewed',
            'actor_user_id' => $admin->id,
        ]);
    }

    public function test_accepting_a_draft_only_records_review_and_does_not_change_profile_facts(): void
    {
        $admin = $this->signInAdmin();
        $job = $this->createJob();
        $fact = $this->createFact($admin, 'Verified project fact.', true);
        $skill = $this->createSkill($admin, 'TypeScript', true);
        $this->withSession(['admin_mfa_verified_at' => now()->timestamp]);
        Queue::fake();

        $this->postJson("/api/v1/admin/career-agent/jobs/{$job->id}/preparation-runs")
            ->assertAccepted();
        $run = CareerAgentPreparationRun::query()->latest('id')->firstOrFail();
        Http::fake([
            'worker.example.test/prepare' => Http::response([
                'model' => 'test-model',
                'result' => $this->validResult($fact->id, $skill->id),
            ]),
        ]);
        app(CareerAgentPreparationService::class)->process($run->id);

        $this->postJson("/api/v1/admin/career-agent/preparation-runs/{$run->id}/review", [
            'review_status' => 'accepted',
        ])->assertOk()
            ->assertJsonPath('run.review_status', 'accepted');

        $this->assertSame(1, CareerAgentProfileFact::query()->count());
        $this->assertSame(1, CareerAgentProfileSkill::query()->count());
        $this->assertSame('Verified project fact.', $fact->fresh()->fact);
        $this->assertDatabaseCount('career_agent_preparation_runs', 1);
    }

    public function test_expired_preparation_runs_are_purged_and_audited(): void
    {
        $admin = $this->signInAdmin();
        $job = $this->createJob();
        $fact = $this->createFact($admin, 'Verified project fact.', true);
        $this->withSession(['admin_mfa_verified_at' => now()->timestamp]);
        $run = CareerAgentPreparationRun::query()->create([
            'job_id' => $job->id,
            'requested_by' => $admin->id,
            'status' => 'completed',
            'profile_fact_ids' => [$fact->id],
            'profile_skill_ids' => [],
            'result' => $this->validResult($fact->id, null),
            'review_status' => 'pending',
            'expires_at' => now()->subSecond(),
        ]);

        $this->artisan('career-agent:purge-expired-preparations')->assertSuccessful();

        $this->assertDatabaseMissing('career_agent_preparation_runs', ['id' => $run->id]);
        $this->assertDatabaseHas('career_agent_audit_events', [
            'event_type' => 'agent_preparation_retention_deleted',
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

    private function createJob(): CareerAgentJob
    {
        $source = CareerAgentSource::query()->create([
            'provider' => 'greenhouse',
            'company_name' => 'Example Corp',
            'board_token' => 'example-board',
            'is_enabled' => true,
            'health_status' => 'healthy',
        ]);

        return CareerAgentJob::query()->create([
            'source_id' => $source->id,
            'provider_job_id' => 'job-42',
            'title' => 'Software Engineer',
            'location' => 'Remote',
            'absolute_url' => 'https://boards.greenhouse.io/example/jobs/42',
            'content_text' => 'Build reliable software with TypeScript.',
            'departments' => [],
            'offices' => [],
            'synced_at' => now(),
        ]);
    }

    private function createFact(User $admin, string $fact, bool $verified): CareerAgentProfileFact
    {
        return CareerAgentProfileFact::query()->create([
            'fact_type' => 'project',
            'fact' => $fact,
            'evidence_note' => 'Synthetic test evidence.',
            'created_by' => $admin->id,
            'verified_by' => $verified ? $admin->id : null,
            'is_verified' => $verified,
            'verified_at' => $verified ? now() : null,
        ]);
    }

    private function createSkill(User $admin, string $skill, bool $verified): CareerAgentProfileSkill
    {
        return CareerAgentProfileSkill::query()->create([
            'skill' => $skill,
            'evidence_note' => 'Synthetic test evidence.',
            'created_by' => $admin->id,
            'verified_by' => $verified ? $admin->id : null,
            'is_verified' => $verified,
            'verified_at' => $verified ? now() : null,
        ]);
    }

    private function validResult(int $factId, ?int $skillId): array
    {
        $skillIds = $skillId === null ? [] : [$skillId];

        return [
            'job_summary' => 'The role focuses on software delivery.',
            'requirements' => [[
                'requirement' => 'Build reliable software with TypeScript.',
                'priority' => 'required',
                'evidence_quote' => 'Build reliable software with TypeScript.',
                'assessment' => 'met',
                'fact_ids' => [$factId],
                'skill_ids' => $skillIds,
            ]],
            'fit_points' => [[
                'analysis' => 'The verified profile aligns with the role.',
                'fact_ids' => [$factId],
                'skill_ids' => $skillIds,
            ]],
            'draft_paragraphs' => [
                [
                    'text' => 'My verified project experience is relevant.',
                    'fact_ids' => [$factId],
                    'skill_ids' => [],
                ],
                [
                    'text' => $skillId === null ? 'My project work is relevant.' : 'My TypeScript skill is relevant.',
                    'fact_ids' => $skillId === null ? [$factId] : [],
                    'skill_ids' => $skillIds,
                ],
            ],
            'questions_for_admin' => [],
        ];
    }
}
