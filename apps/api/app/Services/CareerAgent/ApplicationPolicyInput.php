<?php

namespace App\Services\CareerAgent;

final readonly class ApplicationPolicyInput
{
    public function __construct(
        public int $matchScore,
        public string $employerVerification,
        public bool $officialSource,
        public bool $submissionPermitted,
        public bool $duplicate,
        public int $dailySubmissionAttempts,
        public bool $profileVerified,
        public bool $answersGrounded,
        public bool $hasSensitiveQuestion,
        public bool $supportedMethod,
    ) {}
}
