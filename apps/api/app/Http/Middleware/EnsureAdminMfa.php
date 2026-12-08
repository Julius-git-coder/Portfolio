<?php

namespace App\Http\Middleware;

use App\Services\AdminMfaStatus;
use Closure;
use Illuminate\Http\Request;
use Symfony\Component\HttpFoundation\Response;

class EnsureAdminMfa
{
    public function __construct(private readonly AdminMfaStatus $mfaStatus) {}

    public function handle(Request $request, Closure $next): Response
    {
        $status = $this->mfaStatus->for($request);
        if ($status !== 'verified') {
            $request->session()->forget('admin_mfa_verified_at');

            return response()->json([
                'message' => $status === 'setup_required'
                    ? 'Set up authenticator-app MFA to access administrator data.'
                    : 'Verify an authenticator code to continue.',
                'code' => 'mfa_'.$status,
            ], 428);
        }

        return $next($request);
    }
}
