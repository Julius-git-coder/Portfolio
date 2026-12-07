<?php

namespace Tests\Feature;

use Tests\TestCase;

class HealthTest extends TestCase
{
    public function test_versioned_api_health_endpoint_returns_service_metadata(): void
    {
        $this->getJson('/api/v1/health')
            ->assertOk()
            ->assertExactJson([
                'status' => 'ok',
                'service' => 'portfolio-api',
                'version' => 1,
            ]);
    }
}
