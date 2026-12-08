<?php

namespace Tests\Feature;

use App\Models\PortfolioContentItem;
use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Tests\TestCase;

class PortfolioContentTest extends TestCase
{
    use RefreshDatabase;

    public function test_admin_can_create_update_publish_and_delete_portfolio_content(): void
    {
        $admin = $this->signInAdmin();
        $created = $this->postJson('/api/v1/admin/portfolio-content', [
            'section' => 'projects',
            'slug' => 'portfolio-dashboard',
            'content' => [
                'title' => 'Portfolio Dashboard',
                'description' => 'A managed portfolio project.',
                'tech' => ['React', 'Laravel'],
                'category' => 'featured',
            ],
            'sort_order' => 20,
            'is_published' => false,
        ])
            ->assertCreated()
            ->assertJsonPath('item.is_published', false)
            ->assertJsonPath('item.content.title', 'Portfolio Dashboard');
        $itemId = $created->json('item.id');

        $this->getJson('/api/v1/portfolio-content/projects')
            ->assertOk()
            ->assertJsonCount(0, 'items');

        $this->patchJson("/api/v1/admin/portfolio-content/{$itemId}", [
            'is_published' => true,
            'content' => [
                'title' => 'Portfolio Dashboard',
                'description' => 'Updated project details.',
                'tech' => ['React', 'Laravel', 'PostgreSQL'],
                'category' => 'featured',
            ],
        ])
            ->assertOk()
            ->assertJsonPath('item.content.description', 'Updated project details.');
        $this->assertDatabaseHas('portfolio_content_items', [
            'id' => $itemId,
            'updated_by' => $admin->id,
        ]);

        $this->getJson('/api/v1/portfolio-content/projects')
            ->assertOk()
            ->assertJsonPath('items.0.slug', 'portfolio-dashboard')
            ->assertJsonPath('items.0.content.description', 'Updated project details.');

        $this->deleteJson("/api/v1/admin/portfolio-content/{$itemId}")
            ->assertOk()
            ->assertJsonPath('deleted', true);
        $this->getJson('/api/v1/portfolio-content/projects')
            ->assertOk()
            ->assertJsonCount(0, 'items')
            ->assertJsonPath('hidden_slugs.0', 'portfolio-dashboard');
        $this->assertDatabaseHas('portfolio_content_items', [
            'id' => $itemId,
            'is_deleted' => true,
            'updated_by' => $admin->id,
        ]);

        $this->postJson('/api/v1/admin/portfolio-content', [
            'section' => 'projects',
            'slug' => 'portfolio-dashboard',
            'content' => ['title' => 'Portfolio Dashboard v2', 'category' => 'featured'],
        ])->assertCreated()
            ->assertJsonPath('item.content.title', 'Portfolio Dashboard v2');
        $this->assertDatabaseCount('portfolio_content_items', 1);
        $this->getJson('/api/v1/portfolio-content/projects')
            ->assertOk()
            ->assertJsonCount(1, 'items')
            ->assertJsonPath('items.0.content.title', 'Portfolio Dashboard v2')
            ->assertJsonCount(0, 'hidden_slugs');
    }

    public function test_content_endpoints_require_admin_mfa_and_public_api_excludes_drafts(): void
    {
        $this->getJson('/api/v1/admin/portfolio-content')->assertUnauthorized();

        $admin = User::factory()->create(['is_admin' => true]);
        $this->actingAs($admin);
        $this->getJson('/api/v1/admin/portfolio-content')
            ->assertStatus(428)
            ->assertJsonPath('code', 'mfa_setup_required');

        $admin = $this->signInAdmin();
        PortfolioContentItem::query()->create([
            'section' => 'skills',
            'slug' => 'draft-skill',
            'content' => ['name' => 'Draft Skill'],
            'is_published' => false,
            'created_by' => $admin->id,
            'updated_by' => $admin->id,
        ]);

        $this->getJson('/api/v1/portfolio-content/skills')
            ->assertOk()
            ->assertJsonCount(0, 'items')
            ->assertJsonPath('hidden_slugs.0', 'draft-skill');
    }

    public function test_bootstrap_only_populates_an_empty_section(): void
    {
        $this->signInAdmin();
        $items = [
            ['slug' => 'first-project', 'sort_order' => 0, 'content' => ['title' => 'First']],
            ['slug' => 'second-project', 'sort_order' => 10, 'content' => ['title' => 'Second']],
        ];

        $this->postJson('/api/v1/admin/portfolio-content/bootstrap', [
            'section' => 'projects',
            'items' => $items,
        ])->assertCreated()
            ->assertJsonPath('seeded', true)
            ->assertJsonCount(2, 'items');

        $this->postJson('/api/v1/admin/portfolio-content/bootstrap', [
            'section' => 'projects',
            'items' => $items,
        ])->assertStatus(409)
            ->assertJsonPath('seeded', false);

        $this->assertDatabaseCount('portfolio_content_items', 2);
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
