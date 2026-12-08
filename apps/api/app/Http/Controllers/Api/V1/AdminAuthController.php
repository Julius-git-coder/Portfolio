<?php

namespace App\Http\Controllers\Api\V1;

use App\Http\Controllers\Controller;
use App\Models\User;
use App\Services\AdminMfaStatus;
use Illuminate\Auth\Events\PasswordReset;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Auth;
use Illuminate\Support\Facades\Password;
use Illuminate\Support\Str;
use Illuminate\Validation\Rules\Password as PasswordRule;

class AdminAuthController extends Controller
{
    public function csrfToken(): JsonResponse
    {
        return response()->json(['csrfToken' => csrf_token()])
            ->header('Cache-Control', 'no-store, private');
    }

    public function login(Request $request, AdminMfaStatus $mfaStatus): JsonResponse
    {
        $credentials = $request->validate([
            'email' => ['required', 'email'],
            'password' => ['required', 'string'],
        ]);

        $credentials['email'] = strtolower($credentials['email']);
        $credentials['is_admin'] = true;

        if (! Auth::guard('web')->attempt($credentials)) {
            return response()->json(['message' => 'The provided credentials are invalid.'], 422);
        }

        $request->session()->forget('admin_mfa_verified_at');
        $request->session()->regenerate();
        $user = $request->user();

        return response()->json([
            'user' => [
                'name' => $user->name,
                'email' => $user->email,
            ],
            'mfa_status' => $mfaStatus->for($request),
        ])->header('Cache-Control', 'no-store, private');
    }

    public function session(Request $request, AdminMfaStatus $mfaStatus): JsonResponse
    {
        return response()->json([
            'user' => [
                'name' => $request->user()->name,
                'email' => $request->user()->email,
            ],
            'mfa_status' => $mfaStatus->for($request),
        ])->header('Cache-Control', 'no-store, private');
    }

    public function logout(Request $request): JsonResponse
    {
        Auth::guard('web')->logout();
        $request->session()->invalidate();
        $request->session()->regenerateToken();

        return response()->json(['message' => 'Signed out.'])
            ->header('Cache-Control', 'no-store, private');
    }

    public function sendPasswordResetLink(Request $request): JsonResponse
    {
        $validated = $request->validate([
            'email' => ['required', 'email'],
        ]);

        $user = User::query()->where('email', strtolower($validated['email']))->first();
        if ($user?->is_admin) {
            Password::sendResetLink(['email' => $user->email]);
        }

        return response()->json([
            'message' => 'If an administrator account exists for that email, a reset link has been sent.',
        ])->header('Cache-Control', 'no-store, private');
    }

    public function resetPassword(Request $request): JsonResponse
    {
        $credentials = $request->validate([
            'token' => ['required', 'string'],
            'email' => ['required', 'email'],
            'password' => ['required', 'confirmed', PasswordRule::min(12)],
        ]);

        $credentials['email'] = strtolower($credentials['email']);
        $user = User::query()->where('email', $credentials['email'])->first();
        if (! $user?->is_admin) {
            return response()->json(['message' => 'The password reset link is invalid or has expired.'], 422);
        }

        $status = Password::reset($credentials, function (User $user, string $password): void {
            $user->forceFill([
                'password' => $password,
                'remember_token' => Str::random(60),
            ])->save();

            event(new PasswordReset($user));
        });

        if ($status !== Password::PASSWORD_RESET) {
            return response()->json(['message' => 'The password reset link is invalid or has expired.'], 422);
        }

        return response()->json(['message' => 'Your password has been reset.'])
            ->header('Cache-Control', 'no-store, private');
    }
}
