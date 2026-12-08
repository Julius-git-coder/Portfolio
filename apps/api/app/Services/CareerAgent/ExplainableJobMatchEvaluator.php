<?php

namespace App\Services\CareerAgent;

use App\Models\CareerAgentJob;
use App\Models\CareerAgentProfileSkill;
use Illuminate\Support\Collection;

class ExplainableJobMatchEvaluator
{
    /**
     * @param  Collection<int, CareerAgentProfileSkill>  $verifiedSkills
     */
    public function evaluate(
        CareerAgentJob $job,
        Collection $verifiedSkills,
        int $minimumMatchScore,
    ): JobMatchDecision {
        $fields = [
            'title' => $job->title,
            'description' => $job->content_text ?? '',
            'department' => implode(' ', $job->departments ?? []),
            'office' => implode(' ', $job->offices ?? []),
        ];
        $uniqueSkills = [];

        foreach ($verifiedSkills->where('is_verified', true) as $fact) {
            $skill = trim($fact->skill);
            $key = mb_strtolower($skill, 'UTF-8');
            if ($skill !== '' && ! array_key_exists($key, $uniqueSkills)) {
                $uniqueSkills[$key] = $skill;
            }
        }

        if ($uniqueSkills === []) {
            return new JobMatchDecision(
                score: null,
                matchedEvidence: [],
                missingSkills: [],
                outcome: 'profile_incomplete',
                reasons: ['no_verified_skills'],
            );
        }

        $matchedEvidence = [];
        $missingSkills = [];

        foreach ($uniqueSkills as $skill) {
            $foundIn = [];
            $pattern = '/(?<![\pL\pN])'.preg_quote($skill, '/').'(?![\pL\pN])/iu';

            foreach ($fields as $field => $text) {
                if ($text !== '' && preg_match($pattern, $text) === 1) {
                    $foundIn[] = $field;
                }
            }

            if ($foundIn === []) {
                $missingSkills[] = $skill;
            } else {
                $matchedEvidence[] = [
                    'skill' => $skill,
                    'found_in' => $foundIn,
                ];
            }
        }

        $score = (int) round(
            (count($matchedEvidence) / count($uniqueSkills)) * 100,
            0,
            PHP_ROUND_HALF_UP,
        );
        $meetsThreshold = $score >= $minimumMatchScore;

        return new JobMatchDecision(
            score: $score,
            matchedEvidence: $matchedEvidence,
            missingSkills: $missingSkills,
            outcome: $meetsThreshold ? 'meets_minimum_match_score' : 'below_minimum_match_score',
            reasons: [$meetsThreshold ? 'meets_policy_score_threshold' : 'below_policy_score_threshold'],
        );
    }
}
