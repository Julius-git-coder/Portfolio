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
use ZipArchive;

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

    public function test_admin_can_get_a_temporary_pdf_text_preview_without_persisting_extracted_text(): void
    {
        $admin = $this->signInAdmin();
        $contents = $this->pdfFixture('Synthetic CV evidence: Laravel, React, and PostgreSQL.');
        $document = $this->createStoredDocument(
            $admin,
            'career-agent/cvs/pdf-preview.enc',
            CarbonImmutable::now()->addDay(),
            $contents,
        );

        $response = $this->postJson("/api/v1/admin/career-agent/cvs/{$document->id}/extract")
            ->assertOk()
            ->assertHeader('Cache-Control', 'no-store, private')
            ->assertJsonPath('document_id', $document->id)
            ->assertJsonPath('page_count', 1)
            ->assertJsonPath('truncated', false);

        $this->assertStringContainsString('Laravel', $response->json('text'));
        $this->assertStringContainsString('PostgreSQL', $response->json('text'));
        $this->assertSame(1, CareerAgentAuditEvent::query()->where('event_type', 'cv_text_extracted')->count());

        $auditState = CareerAgentAuditEvent::query()->where('event_type', 'cv_text_extracted')->firstOrFail()->new_state;
        $this->assertArrayNotHasKey('text', $auditState);
        $this->assertStringNotContainsString(
            'Synthetic CV evidence',
            DB::table('career_agent_audit_events')->where('event_type', 'cv_text_extracted')->value('new_state'),
        );
    }

    public function test_admin_can_get_a_temporary_docx_text_preview(): void
    {
        $admin = $this->signInAdmin();
        $contents = $this->docxFixture('Synthetic DOCX evidence: Python and PostgreSQL.');
        $document = $this->createStoredDocument(
            $admin,
            'career-agent/cvs/docx-preview.enc',
            CarbonImmutable::now()->addDay(),
            $contents,
            'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
        );

        $response = $this->postJson("/api/v1/admin/career-agent/cvs/{$document->id}/extract")
            ->assertOk()
            ->assertHeader('Cache-Control', 'no-store, private')
            ->assertJsonPath('document_id', $document->id)
            ->assertJsonPath('page_count', null)
            ->assertJsonPath('truncated', false);

        $this->assertStringContainsString('Python', $response->json('text'));
        $this->assertStringContainsString('PostgreSQL', $response->json('text'));
    }

    public function test_pdf_preview_is_limited_to_ten_pages(): void
    {
        $admin = $this->signInAdmin();
        $contents = $this->pdfFixture('Synthetic CV', 11);
        $document = $this->createStoredDocument(
            $admin,
            'career-agent/cvs/long-preview.enc',
            CarbonImmutable::now()->addDay(),
            $contents,
        );

        $response = $this->postJson("/api/v1/admin/career-agent/cvs/{$document->id}/extract")
            ->assertOk()
            ->assertJsonPath('page_count', 11)
            ->assertJsonPath('truncated', true);

        $this->assertStringContainsString('page 1', $response->json('text'));
        $this->assertStringContainsString('page 10', $response->json('text'));
        $this->assertStringNotContainsString('page 11', $response->json('text'));
    }

    public function test_docx_preview_is_limited_to_fifty_thousand_characters(): void
    {
        $admin = $this->signInAdmin();
        $contents = $this->docxFixture(str_repeat('D', 50010));
        $document = $this->createStoredDocument(
            $admin,
            'career-agent/cvs/large-preview.enc',
            CarbonImmutable::now()->addDay(),
            $contents,
            'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
        );

        $response = $this->postJson("/api/v1/admin/career-agent/cvs/{$document->id}/extract")
            ->assertOk()
            ->assertJsonPath('truncated', true);

        $this->assertSame(50000, mb_strlen($response->json('text'), 'UTF-8'));
    }

    public function test_scanned_or_empty_pdf_returns_a_clear_error_without_an_audit_text_payload(): void
    {
        $admin = $this->signInAdmin();
        $contents = $this->pdfFixture('');
        $document = $this->createStoredDocument(
            $admin,
            'career-agent/cvs/no-text-preview.enc',
            CarbonImmutable::now()->addDay(),
            $contents,
        );

        $this->postJson("/api/v1/admin/career-agent/cvs/{$document->id}/extract")
            ->assertUnprocessable()
            ->assertJsonPath('message', 'No readable text was found. Scanned PDFs require OCR, which is not supported.');

        $this->assertDatabaseMissing('career_agent_audit_events', ['event_type' => 'cv_text_extracted']);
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
        $this->postJson("/api/v1/admin/career-agent/cvs/{$expiredDocument->id}/extract")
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
        $this->postJson('/api/v1/admin/career-agent/cvs/1/extract')->assertUnauthorized();

        $admin = User::factory()->create(['is_admin' => true]);
        $this->actingAs($admin);
        $this->getJson('/api/v1/admin/career-agent/cvs')
            ->assertStatus(428)
            ->assertJsonPath('code', 'mfa_setup_required');
        $this->postJson('/api/v1/admin/career-agent/cvs/1/extract')->assertStatus(428);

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
        $this->postJson("/api/v1/admin/career-agent/cvs/{$documentId}/extract")->assertNotFound();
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

    private function createStoredDocument(
        User $admin,
        string $storagePath,
        CarbonImmutable $expiresAt,
        string $contents = 'encrypted CV content',
        string $mimeType = 'application/pdf',
    ): CareerAgentCvDocument {
        Storage::disk('career_agent_private')->put($storagePath, Crypt::encryptString($contents));

        return CareerAgentCvDocument::query()->create([
            'user_id' => $admin->id,
            'name' => 'Test CV',
            'original_filename' => basename($storagePath),
            'mime_type' => $mimeType,
            'size_bytes' => strlen($contents),
            'storage_disk' => 'career_agent_private',
            'storage_path' => $storagePath,
            'expires_at' => $expiresAt,
        ]);
    }

    private function pdfFixture(string $text, int $pageCount = 1): string
    {
        $objects = [
            '<< /Type /Catalog /Pages 2 0 R >>',
            '<< /Type /Pages /Kids ['.implode(' ', array_map(
                fn (int $page): string => (3 + (($page - 1) * 2)).' 0 R',
                range(1, $pageCount),
            ))."] /Count {$pageCount} >>",
        ];
        $fontObject = 3 + (2 * $pageCount);
        for ($page = 1; $page <= $pageCount; $page++) {
            $pageObject = 3 + (($page - 1) * 2);
            $contentObject = $pageObject + 1;
            $pageText = $text === '' ? '' : "{$text} page {$page}";
            $escapedText = str_replace(['\\', '(', ')'], ['\\\\', '\\(', '\\)'], $pageText);
            $stream = "BT /F1 12 Tf 72 720 Td ({$escapedText}) Tj ET";

            $objects[] = "<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Resources << /Font << /F1 {$fontObject} 0 R >> >> /Contents {$contentObject} 0 R >>";
            $objects[] = '<< /Length '.strlen($stream)." >>\nstream\n{$stream}\nendstream";
        }
        $objects[] = '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>';

        $pdf = "%PDF-1.4\n";
        $offsets = [0];
        foreach ($objects as $index => $object) {
            $offsets[] = strlen($pdf);
            $pdf .= ($index + 1)." 0 obj\n{$object}\nendobj\n";
        }

        $xrefOffset = strlen($pdf);
        $pdf .= "xref\n0 ".count($offsets)."\n0000000000 65535 f \n";
        foreach (array_slice($offsets, 1) as $offset) {
            $pdf .= sprintf("%010d 00000 n \n", $offset);
        }

        return $pdf."trailer\n<< /Size ".count($offsets)." /Root 1 0 R >>\nstartxref\n{$xrefOffset}\n%%EOF\n";
    }

    private function docxFixture(string $text): string
    {
        $temporaryFile = tempnam(sys_get_temp_dir(), 'career-agent-test-cv-');
        if (! is_string($temporaryFile)) {
            throw new \RuntimeException('A temporary test document could not be created.');
        }

        try {
            $zip = new ZipArchive;
            if ($zip->open($temporaryFile, ZipArchive::CREATE | ZipArchive::OVERWRITE) !== true) {
                throw new \RuntimeException('A temporary DOCX test archive could not be created.');
            }

            $xml = '<?xml version="1.0" encoding="UTF-8"?>'
                .'<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">'
                .'<w:body><w:p><w:r><w:t xml:space="preserve">'
                .htmlspecialchars($text, ENT_XML1 | ENT_QUOTES, 'UTF-8')
                .'</w:t></w:r></w:p></w:body></w:document>';
            $added = $zip->addFromString('word/document.xml', $xml);
            $closed = $zip->close();
            if (! $added || ! $closed) {
                throw new \RuntimeException('A temporary DOCX test document could not be written.');
            }

            $contents = file_get_contents($temporaryFile);
            if (! is_string($contents)) {
                throw new \RuntimeException('A temporary DOCX test document could not be read.');
            }

            return $contents;
        } finally {
            if (is_file($temporaryFile) && ! unlink($temporaryFile)) {
                throw new \RuntimeException('The temporary DOCX test file could not be removed.');
            }
        }
    }
}
