<?php

namespace Tests\Feature;

use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\Hash;
use Illuminate\Support\Facades\Password;
use Tests\TestCase;

class AdminAuthTest extends TestCase
{
    use RefreshDatabase;

    public function test_admin_can_sign_in_and_maintain_a_session(): void
    {
        User::factory()->create([
            'email' => 'admin@example.com',
            'password' => 'correct horse battery staple',
            'is_admin' => true,
        ]);

        $this->postJson('/api/v1/admin/login', [
            'email' => 'ADMIN@example.com',
            'password' => 'correct horse battery staple',
        ])
            ->assertOk()
            ->assertJsonPath('user.email', 'admin@example.com');

        $this->getJson('/api/v1/admin/session')
            ->assertOk()
            ->assertJsonPath('user.email', 'admin@example.com');

        $this->postJson('/api/v1/admin/logout')
            ->assertOk();

        $this->getJson('/api/v1/admin/session')->assertUnauthorized();
    }

    public function test_non_admin_users_cannot_sign_in_or_access_admin_routes(): void
    {
        User::factory()->create([
            'email' => 'user@example.com',
            'password' => 'correct horse battery staple',
        ]);

        $this->postJson('/api/v1/admin/login', [
            'email' => 'user@example.com',
            'password' => 'correct horse battery staple',
        ])->assertUnprocessable();

        $this->getJson('/api/v1/admin/session')->assertUnauthorized();
    }

    public function test_admin_can_reset_password_with_a_valid_token(): void
    {
        $user = User::factory()->create([
            'email' => 'admin@example.com',
            'is_admin' => true,
        ]);
        $token = Password::createToken($user);

        $this->postJson('/api/v1/admin/password/reset', [
            'email' => $user->email,
            'token' => $token,
            'password' => 'a new secure password',
            'password_confirmation' => 'a new secure password',
        ])->assertOk();

        $this->assertTrue(Hash::check('a new secure password', $user->fresh()->password));
    }

    public function test_non_admin_cannot_use_an_admin_password_reset_token(): void
    {
        $user = User::factory()->create(['email' => 'user@example.com']);
        $token = Password::createToken($user);

        $this->postJson('/api/v1/admin/password/reset', [
            'email' => $user->email,
            'token' => $token,
            'password' => 'a new secure password',
            'password_confirmation' => 'a new secure password',
        ])->assertUnprocessable();
    }
}
