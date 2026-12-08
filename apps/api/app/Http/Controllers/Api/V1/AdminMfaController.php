<?php

namespace App\Http\Controllers\Api\V1;

use App\Http\Controllers\Controller;
use App\Models\User;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use PragmaRX\Google2FA\Google2FA;

class AdminMfaController extends Controller
{
    public function setup(Request $request, Google2FA $google2fa): JsonResponse
    {
        $user = $request->user()->fresh();
        if ($user->two_factor_confirmed_at) {
            return response()->json(['message' => 'Authenticator MFA is already enabled.'], 409);
        }

        $secret = $google2fa->generateSecretKey();
        $user->forceFill([
            'two_factor_secret' => $secret,
            'two_factor_recovery_codes' => null,
            'two_factor_last_used_at' => null,
        ])->save();

        return response()->json([
            'secret' => $secret,
            'otpauth_uri' => $google2fa->getQRCodeUrl(config('app.name'), $user->email, $secret),
            'account' => $user->email,
            'issuer' => config('app.name'),
        ])->header('Cache-Control', 'no-store, private');
    }

    public function confirm(Request $request, Google2FA $google2fa): JsonResponse
    {
        $validated = $request->validate([
            'code' => ['required', 'string', 'regex:/\A\d{6}\z/'],
        ]);
        $userId = $request->user()->id;
        $result = DB::transaction(function () use ($google2fa, $validated, $userId): array {
            $user = User::query()->whereKey($userId)->lockForUpdate()->firstOrFail();
            if ($user->two_factor_confirmed_at) {
                return ['status' => 'already_enabled'];
            }

            $secret = $user->two_factor_secret;
            if (! is_string($secret) || $secret === '') {
                return ['status' => 'setup_required'];
            }

            $counter = $google2fa->verifyKeyNewer($secret, $validated['code'], -1, 1);
            if ($counter === false) {
                return ['status' => 'invalid_code'];
            }

            $recoveryCodes = [];
            $recoveryCodeHashes = [];
            for ($index = 0; $index < 10; $index++) {
                $recoveryCode = strtoupper(bin2hex(random_bytes(12)));
                $recoveryCodes[] = $recoveryCode;
                $recoveryCodeHashes[] = hash('sha256', strtolower($recoveryCode));
            }

            $user->forceFill([
                'two_factor_confirmed_at' => now(),
                'two_factor_last_used_at' => $counter,
                'two_factor_recovery_codes' => $recoveryCodeHashes,
            ])->save();

            return ['status' => 'confirmed', 'recovery_codes' => $recoveryCodes];
        });

        if ($result['status'] === 'already_enabled') {
            return response()->json(['message' => 'Authenticator MFA is already enabled.'], 409);
        }
        if ($result['status'] === 'setup_required') {
            return response()->json(['message' => 'Start authenticator setup before confirming a code.'], 409);
        }
        if ($result['status'] === 'invalid_code') {
            return response()->json(['message' => 'The authenticator code is invalid or expired.'], 422);
        }

        $request->session()->put('admin_mfa_verified_at', now()->timestamp);
        $request->session()->regenerate();

        return response()->json([
            'mfa_status' => 'verified',
            'recovery_codes' => $result['recovery_codes'],
        ])->header('Cache-Control', 'no-store, private');
    }

    public function challenge(Request $request, Google2FA $google2fa): JsonResponse
    {
        $validated = $request->validate([
            'code' => ['nullable', 'string', 'regex:/\A\d{6}\z/'],
            'recovery_code' => ['nullable', 'string', 'regex:/\A[a-fA-F0-9]{24}\z/'],
        ]);
        $hasCode = isset($validated['code']);
        $hasRecoveryCode = isset($validated['recovery_code']);
        if ($hasCode === $hasRecoveryCode) {
            return response()->json([
                'message' => 'Enter either an authenticator code or one recovery code.',
                'errors' => ['code' => ['Provide exactly one second factor.']],
            ], 422);
        }

        $userId = $request->user()->id;
        $result = DB::transaction(function () use (
            $google2fa,
            $validated,
            $hasRecoveryCode,
            $userId,
        ): array {
            $user = User::query()->whereKey($userId)->lockForUpdate()->firstOrFail();
            if (! $user->two_factor_confirmed_at) {
                return ['status' => 'setup_required'];
            }

            if ($hasRecoveryCode) {
                $recoveryCodeHash = hash('sha256', strtolower($validated['recovery_code']));
                $recoveryCodeHashes = $user->two_factor_recovery_codes ?? [];
                $matched = false;
                foreach ($recoveryCodeHashes as $storedHash) {
                    if (is_string($storedHash) && hash_equals($storedHash, $recoveryCodeHash)) {
                        $matched = true;
                        break;
                    }
                }

                if (! $matched) {
                    return ['status' => 'invalid_code'];
                }

                $user->forceFill([
                    'two_factor_secret' => null,
                    'two_factor_recovery_codes' => null,
                    'two_factor_last_used_at' => null,
                    'two_factor_confirmed_at' => null,
                ])->save();

                return ['status' => 'setup_required', 'recovery_used' => true];
            }

            $secret = $user->two_factor_secret;
            if (! is_string($secret) || $secret === '') {
                return ['status' => 'setup_required'];
            }

            $counter = $google2fa->verifyKeyNewer(
                $secret,
                $validated['code'],
                $user->two_factor_last_used_at,
                1,
            );
            if ($counter === false) {
                return ['status' => 'invalid_code'];
            }

            $user->forceFill([
                'two_factor_last_used_at' => $counter === true
                    ? $google2fa->getTimestamp()
                    : $counter,
            ])->save();

            return ['status' => 'verified'];
        });

        if ($result['status'] === 'invalid_code') {
            return response()->json(['message' => 'The authenticator or recovery code is invalid or already used.'], 422);
        }
        if ($result['status'] === 'setup_required') {
            $request->session()->forget('admin_mfa_verified_at');
            $request->session()->regenerate();

            return response()->json([
                'mfa_status' => 'setup_required',
                'message' => isset($result['recovery_used'])
                    ? 'Recovery accepted. Set up a new authenticator to continue.'
                    : 'Set up authenticator-app MFA to continue.',
            ])->header('Cache-Control', 'no-store, private');
        }

        $request->session()->put('admin_mfa_verified_at', now()->timestamp);
        $request->session()->regenerate();

        return response()->json(['mfa_status' => 'verified'])
            ->header('Cache-Control', 'no-store, private');
    }
}
