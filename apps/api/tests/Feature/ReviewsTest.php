<?php

namespace Tests\Feature;

use App\Models\Review;
use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use PragmaRX\Google2FA\Google2FA;
use Tests\TestCase;

class ReviewsTest extends TestCase
{
    use RefreshDatabase;

    public function test_public_can_submit_and_read_valid_reviews(): void
    {
        $this->postJson('/api/v1/reviews', [
            'name' => 'Julius Client',
            'role' => '',
            'rating' => 5,
            'text' => 'Excellent work.',
        ])
            ->assertCreated()
            ->assertJsonPath('role', 'Client')
            ->assertJsonPath('rating', 5);

        $this->getJson('/api/v1/reviews')
            ->assertOk()
            ->assertJsonCount(1)
            ->assertJsonPath('0.name', 'Julius Client');
    }

    public function test_public_review_submission_rejects_invalid_ratings(): void
    {
        $this->postJson('/api/v1/reviews', [
            'name' => 'Client',
            'rating' => 6,
            'text' => 'Not valid.',
        ])->assertUnprocessable();
    }

    public function test_only_admins_can_delete_reviews(): void
    {
        $review = Review::query()->create([
            'name' => 'Client',
            'role' => 'Founder',
            'rating' => 5,
            'text' => 'Good work.',
            'date' => now(),
        ]);

        $this->deleteJson("/api/v1/admin/reviews/{$review->id}")
            ->assertUnauthorized();

        $admin = User::factory()->create([
            'email' => 'admin@example.com',
            'password' => 'correct horse battery staple',
            'is_admin' => true,
        ]);
        $google2fa = app(Google2FA::class);
        $secret = $google2fa->generateSecretKey();
        $admin->forceFill([
            'two_factor_secret' => $secret,
            'two_factor_confirmed_at' => now(),
            'two_factor_last_used_at' => $google2fa->getTimestamp() - 1,
        ])->save();
        $this->postJson('/api/v1/admin/login', [
            'email' => 'admin@example.com',
            'password' => 'correct horse battery staple',
        ])->assertOk()->assertJsonPath('mfa_status', 'challenge_required');

        $this->postJson('/api/v1/admin/mfa/challenge', [
            'code' => $google2fa->getCurrentOtp($secret),
        ])->assertOk()->assertJsonPath('mfa_status', 'verified');

        $this->deleteJson("/api/v1/admin/reviews/{$review->id}")
            ->assertOk();

        $this->assertDatabaseMissing('reviews', ['id' => $review->id]);
    }
}
