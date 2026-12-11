<?php

use App\Http\Controllers\Api\V1\AdminAuthController;
use App\Http\Controllers\Api\V1\AdminMfaController;
use App\Http\Controllers\Api\V1\CareerAgentController;
use App\Http\Controllers\Api\V1\CareerAgentCvController;
use App\Http\Controllers\Api\V1\CareerAgentMatchController;
use App\Http\Controllers\Api\V1\CareerAgentPreparationController;
use App\Http\Controllers\Api\V1\CareerAgentProfileController;
use App\Http\Controllers\Api\V1\CareerAgentProfileFactController;
use App\Http\Controllers\Api\V1\CareerAgentSourceController;
use App\Http\Controllers\Api\V1\PortfolioContentController;
use App\Http\Controllers\Api\V1\PortfolioContentImageController;
use App\Http\Controllers\Api\V1\ReviewController;
use Illuminate\Support\Facades\Route;

Route::get('/v1/health', fn () => response()->json([
    'status' => 'ok',
    'service' => 'portfolio-api',
    'version' => 1,
]));

Route::get('/v1/reviews', [ReviewController::class, 'index']);
Route::post('/v1/reviews', [ReviewController::class, 'store'])->middleware('throttle:5,1');
Route::get('/v1/portfolio-content/{section}', [PortfolioContentController::class, 'publicIndex']);
Route::get('/v1/portfolio-content/images/{uuid}', [PortfolioContentImageController::class, 'show']);

Route::middleware('web')->group(function (): void {
    Route::get('/v1/csrf-token', [AdminAuthController::class, 'csrfToken']);
    Route::post('/v1/admin/login', [AdminAuthController::class, 'login'])->middleware('throttle:6,1');
    Route::post('/v1/admin/password/forgot', [AdminAuthController::class, 'sendPasswordResetLink'])->middleware('throttle:3,1');
    Route::post('/v1/admin/password/reset', [AdminAuthController::class, 'resetPassword'])->middleware('throttle:3,1');

    Route::middleware(['auth:web', 'admin'])->prefix('/v1/admin')->group(function (): void {
        Route::get('/session', [AdminAuthController::class, 'session']);
        Route::post('/logout', [AdminAuthController::class, 'logout']);
        Route::post('/mfa/setup', [AdminMfaController::class, 'setup'])->middleware('throttle:5,1');
        Route::post('/mfa/confirm', [AdminMfaController::class, 'confirm'])->middleware('throttle:5,1');
        Route::post('/mfa/challenge', [AdminMfaController::class, 'challenge'])->middleware('throttle:5,1');

        Route::middleware('admin.mfa')->group(function (): void {
            Route::post('/portfolio-content/images', [PortfolioContentImageController::class, 'store'])
                ->middleware('throttle:10,1');
            Route::get('/portfolio-content', [PortfolioContentController::class, 'index']);
            Route::post('/portfolio-content/bootstrap', [PortfolioContentController::class, 'bootstrap']);
            Route::post('/portfolio-content', [PortfolioContentController::class, 'store']);
            Route::patch('/portfolio-content/{portfolioContent}', [PortfolioContentController::class, 'update']);
            Route::delete('/portfolio-content/{portfolioContent}', [PortfolioContentController::class, 'destroy']);
            Route::get('/reviews', [ReviewController::class, 'adminIndex']);
            Route::delete('/reviews/{review}', [ReviewController::class, 'destroy']);
            Route::get('/career-agent', [CareerAgentController::class, 'show']);
            Route::put('/career-agent/policy', [CareerAgentController::class, 'updatePolicy']);
            Route::patch('/career-agent/controls', [CareerAgentController::class, 'updateControls']);
            Route::get('/career-agent/sources', [CareerAgentSourceController::class, 'index']);
            Route::post('/career-agent/sources', [CareerAgentSourceController::class, 'store']);
            Route::patch('/career-agent/sources/{source}', [CareerAgentSourceController::class, 'update']);
            Route::post('/career-agent/sources/{source}/sync', [CareerAgentSourceController::class, 'sync']);
            Route::get('/career-agent/jobs', [CareerAgentSourceController::class, 'jobs']);
            Route::post('/career-agent/jobs/{job}/preparation-runs', [CareerAgentPreparationController::class, 'store'])
                ->middleware('throttle:5,1');
            Route::get('/career-agent/preparation-runs/{preparationRun}', [CareerAgentPreparationController::class, 'show']);
            Route::post('/career-agent/preparation-runs/{preparationRun}/review', [CareerAgentPreparationController::class, 'review']);
            Route::get('/career-agent/profile/skills', [CareerAgentProfileController::class, 'index']);
            Route::post('/career-agent/profile/skills', [CareerAgentProfileController::class, 'store']);
            Route::post('/career-agent/profile/import-portfolio', [CareerAgentProfileController::class, 'importPortfolio']);
            Route::patch('/career-agent/profile/skills/{profileSkill}', [CareerAgentProfileController::class, 'update']);
            Route::delete('/career-agent/profile/skills/{profileSkill}', [CareerAgentProfileController::class, 'destroy']);
            Route::get('/career-agent/profile/facts', [CareerAgentProfileFactController::class, 'index']);
            Route::post('/career-agent/profile/facts', [CareerAgentProfileFactController::class, 'store']);
            Route::patch('/career-agent/profile/facts/{profileFact}', [CareerAgentProfileFactController::class, 'update']);
            Route::delete('/career-agent/profile/facts/{profileFact}', [CareerAgentProfileFactController::class, 'destroy']);
            Route::post('/career-agent/jobs/{job}/evaluate', [CareerAgentMatchController::class, 'evaluate']);
            Route::get('/career-agent/cvs', [CareerAgentCvController::class, 'index']);
            Route::post('/career-agent/cvs', [CareerAgentCvController::class, 'store'])->middleware('throttle:10,1');
            Route::get('/career-agent/cvs/{cv}/download', [CareerAgentCvController::class, 'download']);
            Route::post('/career-agent/cvs/{cv}/extract', [CareerAgentCvController::class, 'extract'])->middleware('throttle:5,1');
            Route::post('/career-agent/cvs/{cv}/suggestions', [CareerAgentCvController::class, 'createProfileSuggestions'])
                ->middleware('throttle:5,1');
            Route::delete('/career-agent/cvs/{cv}', [CareerAgentCvController::class, 'destroy']);
        });
    });
});
