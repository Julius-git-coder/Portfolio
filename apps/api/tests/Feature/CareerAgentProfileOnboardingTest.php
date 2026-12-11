<?php

namespace Tests\Feature;

use App\Models\CareerAgentAuditEvent;
use App\Models\CareerAgentCvDocument;
use App\Models\CareerAgentProfileFact;
use App\Models\CareerAgentProfileSkill;
use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\Crypt;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Storage;
use Tests\TestCase;

class CareerAgentProfileOnboardingTest extends TestCase
{
    use RefreshDatabase;

    protected function setUp(): void
    {
        parent::setUp();

        config(['career_agent.cv_storage_disk' => 'career_agent_private']);
        Storage::fake('career_agent_private');
    }

    public function test_cv_suggestions_are_extracted_locally_linked_to_the_cv_and_unverified(): void
    {
        $admin = $this->signInAdmin();
        $text = "PROFESSIONAL EXPERIENCE\nBackend Engineer at Example Co\n- Built secure APIs using Laravel and PostgreSQL\n\nSKILLS\nLaravel, React, PostgreSQL, candidate@example.com";
        $document = $this->createCvDocument($admin, $text);

        $response = $this->postJson("/api/v1/admin/career-agent/cvs/{$document->id}/suggestions")
            ->assertOk()
            ->assertHeader('Cache-Control', 'no-store, private')
            ->assertJsonPath('document_id', $document->id)
            ->assertJsonPath('truncated', false)
            ->assertJsonPath('facts_added', 2)
            ->assertJsonPath('skills_added', 3);

        $this->assertArrayNotHasKey('text', $response->json());
        $facts = CareerAgentProfileFact::query()->get();
        $skills = CareerAgentProfileSkill::query()->get();
        $this->assertCount(2, $facts);
        $this->assertCount(3, $skills);
        $this->assertSame([$document->id], $facts->pluck('cv_document_id')->unique()->all());
        $this->assertTrue($facts->every(fn (CareerAgentProfileFact $fact): bool => ! $fact->is_verified));
        $this->assertTrue($skills->every(fn (CareerAgentProfileSkill $skill): bool => ! $skill->is_verified));
        $this->assertStringContainsString('line', $facts->first()->evidence_note);
        $this->assertStringNotContainsString('candidate@example.com', json_encode($facts->toArray()).json_encode($skills->toArray()));
        $this->assertStringNotContainsString(
            'Built secure APIs',
            DB::table('career_agent_profile_facts')->value('fact'),
        );

        $auditState = CareerAgentAuditEvent::query()
            ->where('event_type', 'profile_onboarding_imported')
            ->value('new_state');
        $this->assertSame('cv', $auditState['source']);
        $this->assertArrayNotHasKey('text', $auditState);

        $this->postJson("/api/v1/admin/career-agent/cvs/{$document->id}/suggestions")
            ->assertOk()
            ->assertJsonPath('facts_added', 0)
            ->assertJsonPath('skills_added', 0)
            ->assertJsonPath('duplicates_skipped', 5);
        $this->assertDatabaseCount('career_agent_profile_facts', 2);
        $this->assertDatabaseCount('career_agent_profile_skills', 3);
    }

    public function test_public_portfolio_import_creates_deduplicated_unverified_suggestions(): void
    {
        $this->signInAdmin();
        $payload = [
            'experience' => [[
                'slug' => 'example-engineer',
                'fact' => 'Software engineer at Example Co, building reliable APIs.',
            ]],
            'projects' => [[
                'slug' => 'portfolio-platform',
                'fact' => 'Built a portfolio platform using Laravel and React.',
            ]],
            'skills' => [[
                'slug' => 'react',
                'skill' => 'React',
            ]],
        ];

        $this->postJson('/api/v1/admin/career-agent/profile/import-portfolio', $payload)
            ->assertOk()
            ->assertJsonPath('facts_added', 2)
            ->assertJsonPath('skills_added', 1)
            ->assertJsonPath('duplicates_skipped', 0);

        $facts = CareerAgentProfileFact::query()->get();
        $skills = CareerAgentProfileSkill::query()->get();
        $this->assertTrue($facts->every(fn (CareerAgentProfileFact $fact): bool => ! $fact->is_verified));
        $this->assertTrue($skills->every(fn (CareerAgentProfileSkill $skill): bool => ! $skill->is_verified));
        $this->assertStringContainsString('Public UserView portfolio', $facts->first()->evidence_note);
        $this->assertNull($facts->first()->cv_document_id);

        $this->postJson('/api/v1/admin/career-agent/profile/import-portfolio', $payload)
            ->assertOk()
            ->assertJsonPath('facts_added', 0)
            ->assertJsonPath('skills_added', 0)
            ->assertJsonPath('duplicates_skipped', 3);
        $this->assertDatabaseCount('career_agent_profile_facts', 2);
        $this->assertDatabaseCount('career_agent_profile_skills', 1);
    }

    public function test_cv_suggestion_endpoint_does_not_create_facts_for_unrecognized_sections(): void
    {
        $admin = $this->signInAdmin();
        $document = $this->createCvDocument($admin, 'A plain paragraph without recognized CV sections.');

        $this->postJson("/api/v1/admin/career-agent/cvs/{$document->id}/suggestions")
            ->assertOk()
            ->assertJsonPath('facts_added', 0)
            ->assertJsonPath('skills_added', 0);
        $this->assertDatabaseCount('career_agent_profile_facts', 0);
        $this->assertDatabaseCount('career_agent_profile_skills', 0);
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

    private function createCvDocument(User $admin, string $text): CareerAgentCvDocument
    {
        $storagePath = 'career-agent/cvs/onboarding-'.uniqid().'.enc';
        $contents = $this->pdfFixture($text);
        Storage::disk('career_agent_private')->put($storagePath, Crypt::encryptString($contents));

        return CareerAgentCvDocument::query()->create([
            'user_id' => $admin->id,
            'name' => 'Onboarding CV',
            'original_filename' => 'onboarding.pdf',
            'mime_type' => 'application/pdf',
            'size_bytes' => strlen($contents),
            'storage_disk' => 'career_agent_private',
            'storage_path' => $storagePath,
            'expires_at' => now()->addDay(),
        ]);
    }

    private function pdfFixture(string $text): string
    {
        $contentStream = 'BT /F1 12 Tf 72 720 Td ';
        foreach (preg_split('/\R/u', $text) ?: [] as $line) {
            $escapedLine = str_replace(['\\', '(', ')'], ['\\\\', '\\(', '\\)'], $line);
            $contentStream .= "({$escapedLine}) Tj 0 -14 Td ";
        }
        $contentStream .= 'ET';
        $objects = [
            '<< /Type /Catalog /Pages 2 0 R >>',
            '<< /Type /Pages /Kids [3 0 R] /Count 1 >>',
            '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Resources << /Font << /F1 5 0 R >> >> /Contents 4 0 R >>',
            '<< /Length '.strlen($contentStream)." >>\nstream\n{$contentStream}\nendstream",
            '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>',
        ];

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
}
