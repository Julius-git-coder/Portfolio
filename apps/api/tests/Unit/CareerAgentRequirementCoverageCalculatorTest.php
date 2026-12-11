<?php

namespace Tests\Unit;

use App\Services\CareerAgent\CareerAgentRequirementCoverageCalculator;
use PHPUnit\Framework\TestCase;

class CareerAgentRequirementCoverageCalculatorTest extends TestCase
{
    public function test_calculates_weighted_coverage_of_job_requirements(): void
    {
        $assessment = (new CareerAgentRequirementCoverageCalculator)->calculate([
            ['priority' => 'required', 'assessment' => 'met'],
            ['priority' => 'required', 'assessment' => 'partial'],
            ['priority' => 'preferred', 'assessment' => 'not_proven'],
            ['priority' => 'unspecified', 'assessment' => 'met'],
        ]);

        $this->assertSame([
            'score' => 67,
            'required_count' => 2,
            'preferred_count' => 1,
            'unspecified_count' => 1,
            'met_count' => 2,
            'partial_count' => 1,
            'not_proven_count' => 1,
        ], $assessment);
    }

    public function test_returns_no_score_when_the_listing_has_no_explicit_requirements(): void
    {
        $assessment = (new CareerAgentRequirementCoverageCalculator)->calculate([]);

        $this->assertSame([
            'score' => null,
            'required_count' => 0,
            'preferred_count' => 0,
            'unspecified_count' => 0,
            'met_count' => 0,
            'partial_count' => 0,
            'not_proven_count' => 0,
        ], $assessment);
    }
}
