<?php

namespace Tests\Feature;

use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Hash;
use Illuminate\Support\Facades\Password;
use PragmaRX\Google2FA\Google2FA;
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
            ->assertJsonPath('user.email', 'admin@example.com')
            ->assertJsonPath('mfa_status', 'setup_required');

        $this->getJson('/api/v1/admin/reviews')
            ->assertStatus(428)
            ->assertJsonPath('code', 'mfa_setup_required');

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

    public function test_authenticator_setup_issues_hashed_recovery_codes_and_blocks_totp_replay(): void
    {
        $user = User::factory()->create([
            'email' => 'admin@example.com',
            'password' => 'correct horse battery staple',
            'is_admin' => true,
        ]);
        $this->signIn($user);

        $setup = $this->postJson('/api/v1/admin/mfa/setup')
            ->assertOk()
            ->assertHeader('Cache-Control', 'no-store, private');
        $secret = $setup->json('secret');
        $this->assertIsString($secret);
        $this->assertNotSame($secret, DB::table('users')->where('id', $user->id)->value('two_factor_secret'));

        $code = app(Google2FA::class)->getCurrentOtp($secret);
        $confirmation = $this->postJson('/api/v1/admin/mfa/confirm', ['code' => $code])
            ->assertOk()
            ->assertJsonPath('mfa_status', 'verified')
            ->assertJsonCount(10, 'recovery_codes');

        $recoveryCodes = $confirmation->json('recovery_codes');
        $this->assertMatchesRegularExpression('/\A[A-F0-9]{24}\z/', $recoveryCodes[0]);
        $user->refresh();
        $this->assertNotNull($user->two_factor_confirmed_at);
        $this->assertNotContains($recoveryCodes[0], $user->two_factor_recovery_codes);
        $this->assertContains(
            hash('sha256', strtolower($recoveryCodes[0])),
            $user->two_factor_recovery_codes,
        );
        $this->assertNotSame(
            $secret,
            DB::table('users')->where('id', $user->id)->value('two_factor_secret'),
        );
        $this->getJson('/api/v1/admin/reviews')->assertOk();

        $this->postJson('/api/v1/admin/logout')->assertOk();
        $this->postJson('/api/v1/admin/login', [
            'email' => 'admin@example.com',
            'password' => 'correct horse battery staple',
        ])->assertOk()->assertJsonPath('mfa_status', 'challenge_required');

        $this->postJson('/api/v1/admin/mfa/challenge', ['code' => $code])
            ->assertUnprocessable();
    }

    public function test_recovery_code_requires_replacing_the_authenticator_before_admin_access(): void
    {
        $user = User::factory()->create([
            'email' => 'admin@example.com',
            'password' => 'correct horse battery staple',
            'is_admin' => true,
        ]);
        $this->signIn($user);

        $secret = $this->postJson('/api/v1/admin/mfa/setup')->assertOk()->json('secret');
        $confirmation = $this->postJson('/api/v1/admin/mfa/confirm', [
            'code' => app(Google2FA::class)->getCurrentOtp($secret),
        ])->assertOk();
        $recoveryCode = $confirmation->json('recovery_codes.0');

        $this->postJson('/api/v1/admin/logout')->assertOk();
        $this->postJson('/api/v1/admin/login', [
            'email' => 'admin@example.com',
            'password' => 'correct horse battery staple',
        ])->assertOk()->assertJsonPath('mfa_status', 'challenge_required');

        $this->postJson('/api/v1/admin/mfa/challenge', ['recovery_code' => $recoveryCode])
            ->assertOk()
            ->assertJsonPath('mfa_status', 'setup_required');

        $user->refresh();
        $this->assertNull($user->two_factor_secret);
        $this->assertNull($user->two_factor_recovery_codes);
        $this->assertNull($user->two_factor_confirmed_at);
        $this->getJson('/api/v1/admin/session')
            ->assertOk()
            ->assertJsonPath('mfa_status', 'setup_required');
        $this->getJson('/api/v1/admin/reviews')->assertStatus(428);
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

    private function signIn(User $user): void
    {
        $this->postJson('/api/v1/admin/login', [
            'email' => $user->email,
            'password' => 'correct horse battery staple',
        ])->assertOk();
    }
}
