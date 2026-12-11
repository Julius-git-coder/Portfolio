<?php

namespace App\Http\Controllers\Api\V1;

use App\Http\Controllers\Controller;
use App\Models\CareerAgentJob;
use App\Services\CareerAgent\CareerAgentEvaluationPresenter;
use App\Services\CareerAgent\CareerAgentJobEvaluationService;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;

class CareerAgentMatchController extends Controller
{
    public function evaluate(
        Request $request,
        CareerAgentJob $job,
        CareerAgentJobEvaluationService $evaluationService,
        CareerAgentEvaluationPresenter $presenter,
    ): JsonResponse {
        $evaluation = $evaluationService->evaluate($job, $request->user()->id);

        return response()->json([
            'evaluation' => $presenter->present($evaluation),
            'submission_blockers' => [
                'Employer verification is not implemented.',
                'Application-submission permission has not been verified.',
                'No application adapter is connected.',
            ],
        ])->header('Cache-Control', 'no-store, private');
    }
}
