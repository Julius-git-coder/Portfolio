<?php

namespace App\Services\CareerAgent;

use Illuminate\Http\Client\ConnectionException;
use Illuminate\Http\Client\Response;
use Illuminate\Support\Facades\Http;
use Throwable;

class CareerAgentPreparationWorkerClient
{
    public function isConfigured(): bool
    {
        $url = config('career_agent.preparation.worker_url');
        $token = config('career_agent.preparation.worker_token');
        if (! is_string($url) || ! is_string($token) || strlen($token) < 32) {
            return false;
        }

        try {
            $parts = parse_url($url);
        } catch (Throwable) {
            return false;
        }

        if (
            ! is_array($parts)
            || ! isset($parts['scheme'], $parts['host'], $parts['path'])
            || isset($parts['user'], $parts['pass'], $parts['query'], $parts['fragment'])
        ) {
            return false;
        }

        if (app()->environment('local')) {
            return in_array($parts['scheme'], ['http', 'https'], true)
                && in_array(strtolower($parts['host']), ['127.0.0.1', 'localhost', '[::1]'], true);
        }

        return $parts['scheme'] === 'https';
    }

    /**
     * @throws ConnectionException
     */
    public function prepare(array $payload): Response
    {
        if (! $this->isConfigured()) {
            throw new \InvalidArgumentException('Career-agent preparation worker is not configured.');
        }

        return Http::acceptJson()
            ->withToken(config('career_agent.preparation.worker_token'))
            ->timeout((int) config('career_agent.preparation.worker_timeout_seconds', 45))
            ->post(config('career_agent.preparation.worker_url'), $payload);
    }
}
