<?php

namespace App\Services\CareerAgent;

use RuntimeException;

class GreenhouseConnectorException extends RuntimeException
{
    public function __construct(public readonly string $reason)
    {
        parent::__construct('Greenhouse job-board synchronization failed.');
    }
}
