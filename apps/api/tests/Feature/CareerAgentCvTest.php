<?php

namespace Tests\Feature;

use App\Models\CareerAgentAuditEvent;
use App\Models\CareerAgentCvDocument;
use App\Models\User;
use Carbon\CarbonImmutable;
use Illuminate\Console\Scheduling\Schedule;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Http\UploadedFile;
use Illuminate\Support\Facades\Crypt;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Storage;
use Tests\TestCase;

class CareerAgentCvTest extends TestCase
{
    use RefreshDatabase;

    protected function setUp(): void
    {
        parent::setUp();

        config(['career_agent.cv_storage_disk' => 'career_agent_private']);
        Storage::fake('career_agent_private');
    }

    public function test_admin_can_upload_list_download_and_delete_an_encrypted_cv(): void
    {
        $admin = $this->signInAdmin();
        $contents = "%PDF-1.4\nConfidential candidate profile\n%%EOF";
        $upload = UploadedFile::fake()->createWithContent('candidate-cv.pdf', $contents);

        $response = $this->post('/api/v1/admin/career-agent/cvs', [
            'name' => 'Backend Engineer CV',
            'file' => $upload,
        ], ['Accept' => 'application/json'])
            ->assertCreated()
            ->assertJsonPath('document.name', 'Backend Engineer CV')
            ->assertJsonPath('document.original_filename', 'candidate-cv.pdf')
            ->assertJsonPath('document.size_bytes', strlen($contents));

        $documentId = $response->json('document.id');
        $createdAt = CarbonImmutable::parse($response->json('document.created_at'));
        $expiresAt = CarbonImmutable::parse($response->json('document.expires_at'));
        $retentionSeconds = $expiresAt->getTimestamp() - $createdAt->getTimestamp();
        $this->assertGreaterThanOrEqual(30 * 24 * 60 * 60, $retentionSeconds);
        $this->assertLessThanOrEqual((30 * 24 * 60 * 60) + 1, $retentionSeconds);
        $document = CareerAgentCvDocument::query()->findOrFail($documentId);
        $this->assertSame($admin->id, $document->user_id);
        $this->assertNotSame(
            'Backend Engineer CV',
            DB::table('career_agent_cv_documents')->where('id', $documentId)->value('name'),
        );
        $this->assertNotSame(
            'candidate-cv.pdf',
            DB::table('career_agent_cv_documents')->where('id', $documentId)->value('original_filename'),
        );

        $storedPaths = Storage::disk('career_agent_private')->files('career-agent/cvs');
        $this->assertCount(1, $storedPaths);
        $encryptedContents = Storage::disk('career_agent_private')->get($storedPaths[0]);
        $this->assertStringNotContainsString('Confidential candidate profile', $encryptedContents);
        $this->assertSame($contents, Crypt::decryptString($encryptedContents));

        $list = $this->getJson('/api/v1/admin/career-agent/cvs')
            ->assertOk()
            ->assertJsonPath('storage_mode', 'development_local')
            ->assertJsonPath('documents.0.id', $documentId);
        $this->assertStringNotContainsString($contents, $list->getContent());

        $this->get("/api/v1/admin/career-agent/cvs/{$documentId}/download")
            ->assertOk()
            ->assertHeader('Content-Type', 'application/pdf')
            ->assertHeader('X-Content-Type-Options', 'nosniff')
            ->assertHeader('Cache-Control', 'no-store, private')
            ->assertHeader('Content-Disposition', 'attachment; filename=candidate-cv.pdf')
            ->assertContent($contents);

        $this->deleteJson("/api/v1/admin/career-agent/cvs/{$documentId}")
            ->assertOk();

        $this->assertDatabaseMissing('career_agent_cv_documents', ['id' => $documentId]);
        $this->assertSame([], Storage::disk('career_agent_private')->files('career-agent/cvs'));
        $this->assertSame(1, CareerAgentAuditEvent::query()->where('event_type', 'cv_uploaded')->count());
        $this->assertSame(1, CareerAgentAuditEvent::query()->where('event_type', 'cv_downloaded')->count());
        $this->assertSame(1, CareerAgentAuditEvent::query()->where('event_type', 'cv_deleted')->count());
    }

    public function test_expired_cvs_are_hidden_and_purged_without_deleting_unexpired_documents(): void
    {
        $admin = $this->signInAdmin();
        $expiredPath = 'career-agent/cvs/expired.enc';
        $activePath = 'career-agent/cvs/active.enc';
        $expiredDocument = $this->createStoredDocument($admin, $expiredPath, CarbonImmutable::now()->subSecond());
        $activeDocument = $this->createStoredDocument($admin, $activePath, CarbonImmutable::now()->addDay());

        $this->getJson('/api/v1/admin/career-agent/cvs')
            ->assertOk()
            ->assertJsonCount(1, 'documents')
            ->assertJsonPath('documents.0.id', $activeDocument->id);
        $this->get("/api/v1/admin/career-agent/cvs/{$expiredDocument->id}/download")
            ->assertNotFound();

        $this->artisan('career-agent:purge-expired-cvs')
            ->expectsOutput('Deleted 1 expired CV document(s).')
            ->assertExitCode(0);

        $this->assertDatabaseMissing('career_agent_cv_documents', ['id' => $expiredDocument->id]);
        $this->assertDatabaseHas('career_agent_cv_documents', ['id' => $activeDocument->id]);
        Storage::disk('career_agent_private')->assertMissing($expiredPath);
        Storage::disk('career_agent_private')->assertExists($activePath);
        $this->assertDatabaseHas('career_agent_audit_events', [
            'event_type' => 'cv_retention_deleted',
            'actor_user_id' => null,
        ]);
    }

    public function test_expired_cv_purge_is_scheduled_daily_at_two_utc(): void
    {
        $event = collect(app(Schedule::class)->events())
            ->first(fn ($scheduledEvent): bool => str_contains(
                $scheduledEvent->command,
                'career-agent:purge-expired-cvs',
            ));

        $this->assertNotNull($event);
        $this->assertSame('0 2 * * *', $event->expression);
    }

    public function test_expired_cv_purge_succeeds_when_storage_is_unconfigured_and_nothing_is_expired(): void
    {
        config(['career_agent.cv_storage_disk' => null]);

        $this->artisan('career-agent:purge-expired-cvs')
            ->expectsOutput('No expired CV documents to delete.')
            ->assertExitCode(0);
    }

    public function test_cv_upload_rejects_unsupported_file_types(): void
    {
        $this->signInAdmin();

        $this->post('/api/v1/admin/career-agent/cvs', [
            'name' => 'Other file',
            'file' => UploadedFile::fake()->createWithContent('notes.txt', 'not a CV'),
        ], ['Accept' => 'application/json'])->assertUnprocessable();
    }

    public function test_cv_routes_require_admin_mfa_and_configured_private_storage(): void
    {
        $this->getJson('/api/v1/admin/career-agent/cvs')->assertUnauthorized();

        $admin = User::factory()->create(['is_admin' => true]);
        $this->actingAs($admin);
        $this->getJson('/api/v1/admin/career-agent/cvs')
            ->assertStatus(428)
            ->assertJsonPath('code', 'mfa_setup_required');

        $verifiedAdmin = User::factory()->create(['is_admin' => true]);
        $verifiedAdmin->forceFill([
            'two_factor_secret' => 'feature-test-secret',
            'two_factor_confirmed_at' => now(),
        ])->save();
        $this->actingAs($verifiedAdmin);
        $this->withSession(['admin_mfa_verified_at' => now()->timestamp]);
        config(['career_agent.cv_storage_disk' => null]);
        $this->getJson('/api/v1/admin/career-agent/cvs')->assertStatus(503);

        config(['career_agent.cv_storage_disk' => 'public']);
        $this->getJson('/api/v1/admin/career-agent/cvs')->assertStatus(503);
    }

    public function test_cv_documents_are_private_to_the_admin_who_uploaded_them(): void
    {
        $this->signInAdmin();
        $upload = UploadedFile::fake()->createWithContent('candidate-cv.pdf', "%PDF-1.4\nPrivate\n%%EOF");
        $documentId = $this->post('/api/v1/admin/career-agent/cvs', [
            'name' => 'Candidate CV',
            'file' => $upload,
        ], ['Accept' => 'application/json'])->assertCreated()->json('document.id');

        $otherAdmin = User::factory()->create(['is_admin' => true]);
        $otherAdmin->forceFill([
            'two_factor_secret' => 'feature-test-secret',
            'two_factor_confirmed_at' => now(),
        ])->save();
        $this->actingAs($otherAdmin);
        $this->withSession(['admin_mfa_verified_at' => now()->timestamp]);

        $this->getJson('/api/v1/admin/career-agent/cvs')
            ->assertOk()
            ->assertJsonCount(0, 'documents');
        $this->get("/api/v1/admin/career-agent/cvs/{$documentId}/download")->assertNotFound();
        $this->deleteJson("/api/v1/admin/career-agent/cvs/{$documentId}")->assertNotFound();
    }

    public function test_production_environment_rejects_the_local_cv_disk(): void
    {
        $this->signInAdmin();
        $this->app->detectEnvironment(static fn (): string => 'production');

        $this->getJson('/api/v1/admin/career-agent/cvs')
            ->assertStatus(503)
            ->assertJsonPath('message', 'Non-development CV storage requires a configured private S3-compatible object-storage disk.');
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

    private function createStoredDocument(User $admin, string $storagePath, CarbonImmutable $expiresAt): CareerAgentCvDocument
    {
        $contents = 'encrypted CV content';
        Storage::disk('career_agent_private')->put($storagePath, Crypt::encryptString($contents));

        return CareerAgentCvDocument::query()->create([
            'user_id' => $admin->id,
            'name' => 'Test CV',
            'original_filename' => basename($storagePath),
            'mime_type' => 'application/pdf',
            'size_bytes' => strlen($contents),
            'storage_disk' => 'career_agent_private',
            'storage_path' => $storagePath,
            'expires_at' => $expiresAt,
        ]);
    }
}
