<?php

namespace App\Services\CareerAgent;

use App\Models\CareerAgentJobEvaluation;

class CareerAgentEvaluationPresenter
{
    public function present(CareerAgentJobEvaluation $evaluation): array
    {
        $reasons = match ($evaluation->outcome) {
            'profile_incomplete' => ['no_verified_skills'],
            'below_minimum_match_score' => ['below_policy_score_threshold'],
            default => ['meets_policy_score_threshold'],
        };

        return [
            'id' => $evaluation->id,
            'score' => $evaluation->score,
            'minimum_match_score' => $evaluation->minimum_match_score,
            'policy_version' => $evaluation->policy_version,
            'verified_skill_count' => count($evaluation->profile_skills_snapshot ?? []),
            'profile_skills_snapshot' => $evaluation->profile_skills_snapshot,
            'matched_evidence' => $evaluation->matched_evidence,
            'missing_skills' => $evaluation->missing_skills,
            'outcome' => $evaluation->outcome,
            'reasons' => $reasons,
            'submission_state' => $evaluation->submission_state,
            'evaluated_at' => $evaluation->evaluated_at,
        ];
    }
}
