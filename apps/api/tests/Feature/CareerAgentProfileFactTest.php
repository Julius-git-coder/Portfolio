<?php

namespace Tests\Feature;

use App\Models\CareerAgentAuditEvent;
use App\Models\CareerAgentCvDocument;
use App\Models\CareerAgentProfileFact;
use App\Models\User;
use Carbon\CarbonImmutable;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\Crypt;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Storage;
use Tests\TestCase;

class CareerAgentProfileFactTest extends TestCase
{
    use RefreshDatabase;

    protected function setUp(): void
    {
        parent::setUp();

        config(['career_agent.cv_storage_disk' => 'career_agent_private']);
        Storage::fake('career_agent_private');
    }

    public function test_profile_fact_is_encrypted_and_created_unverified(): void
    {
        $admin = $this->signInAdmin();
        $factText = 'Built an internal scheduling platform using Laravel.';
        $evidenceNote = 'CV, Project Experience section.';

        $response = $this->postJson('/api/v1/admin/career-agent/profile/facts', [
            'fact_type' => 'project',
            'fact' => $factText,
            'evidence_note' => $evidenceNote,
        ])
            ->assertCreated()
            ->assertHeader('Cache-Control', 'no-store, private')
            ->assertJsonPath('fact.fact', $factText)
            ->assertJsonPath('fact.evidence_note', $evidenceNote)
            ->assertJsonPath('fact.is_verified', false);

        $factId = $response->json('fact.id');
        $this->assertNotSame($factText, DB::table('career_agent_profile_facts')->where('id', $factId)->value('fact'));
        $this->assertNotSame(
            $evidenceNote,
            DB::table('career_agent_profile_facts')->where('id', $factId)->value('evidence_note'),
        );
        $this->assertDatabaseHas('career_agent_profile_facts', [
            'id' => $factId,
            'created_by' => $admin->id,
            'is_verified' => false,
            'verified_by' => null,
            'verified_at' => null,
        ]);

        $auditState = CareerAgentAuditEvent::query()->where('event_type', 'profile_fact_added')->firstOrFail()->new_state;
        $this->assertSame($factId, $auditState['fact_id']);
        $this->assertArrayNotHasKey('fact', $auditState);
        $this->assertStringNotContainsString(
            $factText,
            DB::table('career_agent_audit_events')->where('event_type', 'profile_fact_added')->value('new_state'),
        );

        $this->getJson('/api/v1/admin/career-agent/profile/facts')
            ->assertOk()
            ->assertHeader('Cache-Control', 'no-store, private')
            ->assertJsonPath('verified_facts_count', 0)
            ->assertJsonPath('facts.0.fact', $factText);
    }

    public function test_only_supported_professional_fact_types_can_be_added(): void
    {
        $this->signInAdmin();

        $this->postJson('/api/v1/admin/career-agent/profile/facts', [
            'fact_type' => 'work_authorization',
            'fact' => 'Authorized to work in a country.',
            'evidence_note' => 'Personal declaration.',
        ])->assertUnprocessable()
            ->assertJsonValidationErrors('fact_type');

        $this->assertDatabaseCount('career_agent_profile_facts', 0);
    }

    public function test_profile_fact_verification_is_explicit_and_audited_without_fact_contents(): void
    {
        $admin = $this->signInAdmin();
        $fact = CareerAgentProfileFact::query()->create([
            'fact_type' => 'employment',
            'fact' => 'Worked on a synthetic test project.',
            'evidence_note' => 'CV, Experience section.',
            'created_by' => $admin->id,
            'is_verified' => false,
        ]);

        $verifiedResponse = $this->patchJson("/api/v1/admin/career-agent/profile/facts/{$fact->id}", [
            'is_verified' => true,
            'evidence_note' => 'CV, Experience section, reviewed manually.',
        ])
            ->assertOk()
            ->assertJsonPath('fact.is_verified', true);
        $this->assertIsString($verifiedResponse->json('fact.verified_at'));

        $this->assertDatabaseHas('career_agent_profile_facts', [
            'id' => $fact->id,
            'is_verified' => true,
            'verified_by' => $admin->id,
        ]);
        $this->assertDatabaseHas('career_agent_audit_events', [
            'event_type' => 'profile_fact_verified',
            'actor_user_id' => $admin->id,
        ]);

        $this->patchJson("/api/v1/admin/career-agent/profile/facts/{$fact->id}", [
            'is_verified' => false,
            'evidence_note' => 'Evidence needs another review.',
        ])->assertOk()->assertJsonPath('fact.is_verified', false);

        $this->assertDatabaseHas('career_agent_profile_facts', [
            'id' => $fact->id,
            'is_verified' => false,
            'verified_by' => null,
            'verified_at' => null,
        ]);
        $auditJson = CareerAgentAuditEvent::query()
            ->whereIn('event_type', ['profile_fact_verified', 'profile_fact_unverified'])
            ->get()
            ->pluck('new_state')
            ->toJson();
        $this->assertStringNotContainsString('synthetic test project', $auditJson);
    }

    public function test_cv_linked_fact_is_private_and_removed_when_its_source_cv_is_deleted(): void
    {
        $admin = $this->signInAdmin();
        $cv = $this->createCvDocument($admin);

        $factId = $this->postJson('/api/v1/admin/career-agent/profile/facts', [
            'fact_type' => 'certification',
            'fact' => 'Earned a synthetic test certificate.',
            'evidence_note' => 'CV, Certifications section.',
            'cv_document_id' => $cv->id,
        ])
            ->assertCreated()
            ->assertJsonPath('fact.cv_document_id', $cv->id)
            ->json('fact.id');

        $this->deleteJson("/api/v1/admin/career-agent/cvs/{$cv->id}")->assertOk();

        $this->assertDatabaseMissing('career_agent_profile_facts', ['id' => $factId]);
        $this->assertDatabaseMissing('career_agent_cv_documents', ['id' => $cv->id]);
    }

    public function test_cannot_link_a_cv_owned_by_another_admin(): void
    {
        $this->signInAdmin();
        $otherAdmin = User::factory()->create(['is_admin' => true]);
        $cv = $this->createCvDocument($otherAdmin);

        $this->postJson('/api/v1/admin/career-agent/profile/facts', [
            'fact_type' => 'education',
            'fact' => 'Synthetic qualification.',
            'evidence_note' => 'CV, Education section.',
            'cv_document_id' => $cv->id,
        ])->assertUnprocessable()
            ->assertJsonValidationErrors('cv_document_id');
    }

    public function test_profile_fact_routes_require_admin_mfa(): void
    {
        $this->getJson('/api/v1/admin/career-agent/profile/facts')->assertUnauthorized();

        $admin = User::factory()->create(['is_admin' => true]);
        $this->actingAs($admin);
        $this->getJson('/api/v1/admin/career-agent/profile/facts')
            ->assertStatus(428)
            ->assertJsonPath('code', 'mfa_setup_required');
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

    private function createCvDocument(User $admin): CareerAgentCvDocument
    {
        $path = 'career-agent/cvs/source-cv.enc';
        Storage::disk('career_agent_private')->put($path, Crypt::encryptString('synthetic encrypted CV'));

        return CareerAgentCvDocument::query()->create([
            'user_id' => $admin->id,
            'name' => 'Synthetic CV',
            'original_filename' => 'synthetic-cv.pdf',
            'mime_type' => 'application/pdf',
            'size_bytes' => 100,
            'storage_disk' => 'career_agent_private',
            'storage_path' => $path,
            'expires_at' => CarbonImmutable::now()->addDay(),
        ]);
    }
}
