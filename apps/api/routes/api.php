<?php

use App\Http\Controllers\Api\V1\AdminAuthController;
use App\Http\Controllers\Api\V1\CareerAgentController;
use App\Http\Controllers\Api\V1\ReviewController;
use Illuminate\Support\Facades\Route;

Route::get('/v1/health', fn () => response()->json([
    'status' => 'ok',
    'service' => 'portfolio-api',
    'version' => 1,
]));

Route::get('/v1/reviews', [ReviewController::class, 'index']);
Route::post('/v1/reviews', [ReviewController::class, 'store'])->middleware('throttle:5,1');

Route::middleware('web')->group(function (): void {
    Route::get('/v1/csrf-token', [AdminAuthController::class, 'csrfToken']);
    Route::post('/v1/admin/login', [AdminAuthController::class, 'login'])->middleware('throttle:6,1');
    Route::post('/v1/admin/password/forgot', [AdminAuthController::class, 'sendPasswordResetLink'])->middleware('throttle:3,1');
    Route::post('/v1/admin/password/reset', [AdminAuthController::class, 'resetPassword'])->middleware('throttle:3,1');

    Route::middleware(['auth:web', 'admin'])->prefix('/v1/admin')->group(function (): void {
        Route::get('/session', [AdminAuthController::class, 'session']);
        Route::post('/logout', [AdminAuthController::class, 'logout']);
        Route::get('/reviews', [ReviewController::class, 'adminIndex']);
        Route::delete('/reviews/{review}', [ReviewController::class, 'destroy']);
        Route::get('/career-agent', [CareerAgentController::class, 'show']);
        Route::put('/career-agent/policy', [CareerAgentController::class, 'updatePolicy']);
        Route::patch('/career-agent/controls', [CareerAgentController::class, 'updateControls']);
    });
});
