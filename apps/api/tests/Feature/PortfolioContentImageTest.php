<?php

namespace Tests\Feature;

use App\Models\PortfolioContentImage;
use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Http\UploadedFile;
use Illuminate\Support\Facades\Storage;
use Tests\TestCase;

class PortfolioContentImageTest extends TestCase
{
    use RefreshDatabase;

    protected function setUp(): void
    {
        parent::setUp();

        config(['portfolio_content.image_storage_disk' => 'portfolio_media_local']);
        Storage::fake('portfolio_media_local');
    }

    public function test_admin_can_upload_and_publicly_serve_a_safe_portfolio_image(): void
    {
        $admin = $this->signInAdmin();
        $file = UploadedFile::fake()->image('portfolio.png', 640, 480)->size(150);

        $response = $this->post('/api/v1/admin/portfolio-content/images', [
            'file' => $file,
        ], ['Accept' => 'application/json'])
            ->assertCreated()
            ->assertJsonPath('image.mime_type', 'image/png')
            ->assertJsonPath('image.size_bytes', $file->getSize());

        $image = PortfolioContentImage::query()->firstOrFail();
        $this->assertSame($admin->id, $image->created_by);
        $this->assertStringStartsWith('portfolio-content/images/', $image->storage_path);
        $this->assertStringStartsWith('/api/v1/portfolio-content/images/', $response->json('image.url'));
        Storage::disk('portfolio_media_local')->assertExists($image->storage_path);

        $this->get($response->json('image.url'))
            ->assertOk()
            ->assertHeader('Content-Type', 'image/png')
            ->assertHeader('Cache-Control', 'immutable, max-age=31536000, public')
            ->assertHeader('X-Content-Type-Options', 'nosniff');
    }

    public function test_portfolio_image_upload_requires_admin_mfa_and_rejects_svg(): void
    {
        $this->post('/api/v1/admin/portfolio-content/images', [
            'file' => UploadedFile::fake()->image('portfolio.png'),
        ], ['Accept' => 'application/json'])->assertUnauthorized();

        $admin = User::factory()->create(['is_admin' => true]);
        $this->actingAs($admin);
        $this->post('/api/v1/admin/portfolio-content/images', [
            'file' => UploadedFile::fake()->image('portfolio.png'),
        ], ['Accept' => 'application/json'])
            ->assertStatus(428)
            ->assertJsonPath('code', 'mfa_setup_required');

        $this->signInAdmin();
        $this->post('/api/v1/admin/portfolio-content/images', [
            'file' => UploadedFile::fake()->create('unsafe.svg', 2, 'image/svg+xml'),
        ], ['Accept' => 'application/json'])
            ->assertUnprocessable()
            ->assertJsonValidationErrors('file');
        $this->assertDatabaseCount('portfolio_content_images', 0);
    }

    public function test_portfolio_image_upload_requires_durable_storage_outside_local_development(): void
    {
        $this->signInAdmin();
        app()->detectEnvironment(fn () => 'production');
        $csrfToken = str_repeat('a', 40);

        $this->withSession(['_token' => $csrfToken])
            ->withHeader('X-CSRF-TOKEN', $csrfToken)
            ->post('/api/v1/admin/portfolio-content/images', [
                'file' => UploadedFile::fake()->image('portfolio.png'),
            ], ['Accept' => 'application/json'])
            ->assertStatus(503)
            ->assertJsonPath('message', 'Portfolio image uploads require durable object storage outside local development.');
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
