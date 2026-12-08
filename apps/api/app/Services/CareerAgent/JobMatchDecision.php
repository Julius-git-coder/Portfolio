<?php

namespace App\Services\CareerAgent;

class JobMatchDecision
{
    public function __construct(
        public readonly ?int $score,
        public readonly array $matchedEvidence,
        public readonly array $missingSkills,
        public readonly string $outcome,
        public readonly array $reasons,
    ) {}
}
