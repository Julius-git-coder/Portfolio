<?php

namespace App\Services;

use Illuminate\Http\Request;

class AdminMfaStatus
{
    public function for(Request $request): string
    {
        $user = $request->user()?->fresh();
        if (! $user?->two_factor_confirmed_at) {
            return 'setup_required';
        }

        $verifiedAt = $request->session()->get('admin_mfa_verified_at');
        if (! is_numeric($verifiedAt) || (int) $verifiedAt < now()->timestamp - (12 * 60 * 60)) {
            return 'challenge_required';
        }

        return 'verified';
    }
}
