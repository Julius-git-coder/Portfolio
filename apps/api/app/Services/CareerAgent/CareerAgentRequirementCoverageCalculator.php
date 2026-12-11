<?php

namespace App\Services\CareerAgent;

class CareerAgentRequirementCoverageCalculator
{
    /**
     * @param  list<array{priority: string, assessment: string}>  $requirements
     * @return array{score: int|null, required_count: int, preferred_count: int, unspecified_count: int, met_count: int, partial_count: int, not_proven_count: int}
     */
    public function calculate(array $requirements): array
    {
        $totalWeight = 0;
        $earnedHalfPoints = 0;
        $counts = [
            'required_count' => 0,
            'preferred_count' => 0,
            'unspecified_count' => 0,
            'met_count' => 0,
            'partial_count' => 0,
            'not_proven_count' => 0,
        ];

        foreach ($requirements as $requirement) {
            $priority = $requirement['priority'];
            $assessment = $requirement['assessment'];
            $weight = $priority === 'required' ? 2 : 1;

            $counts[$priority.'_count']++;
            $counts[match ($assessment) {
                'met' => 'met_count',
                'partial' => 'partial_count',
                default => 'not_proven_count',
            }]++;

            $totalWeight += $weight;
            $earnedHalfPoints += match ($assessment) {
                'met' => $weight * 2,
                'partial' => $weight,
                default => 0,
            };
        }

        return [
            'score' => $totalWeight === 0
                ? null
                : (int) round(($earnedHalfPoints / ($totalWeight * 2)) * 100, 0, PHP_ROUND_HALF_UP),
            ...$counts,
        ];
    }
}
