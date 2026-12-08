<?php

namespace App\Services\CareerAgent;

final readonly class ApplicationPolicyDecision
{
    /**
     * @param  list<string>  $reasons
     */
    public function __construct(
        public bool $allowed,
        public array $reasons,
    ) {}
}
