<?php

namespace App\Services\CareerAgent;

use App\Models\CareerAgentJob;
use App\Models\CareerAgentSource;
use Carbon\CarbonImmutable;
use Illuminate\Http\Client\ConnectionException;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Http;
use Illuminate\Support\Str;

class GreenhouseJobBoardConnector
{
    private const API_ORIGIN = 'https://boards-api.greenhouse.io';

    public function sync(CareerAgentSource $source): array
    {
        if ($source->provider !== 'greenhouse') {
            throw new GreenhouseConnectorException('unsupported_provider');
        }

        $jobs = $this->fetchJobs($source->board_token);
        $now = now();
        $synced = 0;
        $skipped = 0;

        DB::transaction(function () use ($jobs, $source, $now, &$synced, &$skipped): void {
            $lockedSource = CareerAgentSource::query()
                ->whereKey($source->getKey())
                ->lockForUpdate()
                ->firstOrFail();

            if (! $lockedSource->is_enabled) {
                throw new GreenhouseConnectorException('source_disabled');
            }

            foreach ($jobs as $job) {
                $mapped = $this->mapJob($job, $lockedSource->id, $now);
                if ($mapped === null) {
                    $skipped++;

                    continue;
                }

                CareerAgentJob::query()->updateOrCreate(
                    [
                        'source_id' => $source->id,
                        'provider_job_id' => $mapped['provider_job_id'],
                    ],
                    $mapped,
                );
                $synced++;
            }
        });

        return [
            'synced' => $synced,
            'skipped' => $skipped,
            'pagination' => 'single_response',
        ];
    }

    private function fetchJobs(string $boardToken): array
    {
        $url = self::API_ORIGIN.'/v1/boards/'.rawurlencode($boardToken).'/jobs?content=true';
        $response = null;

        for ($attempt = 1; $attempt <= 3; $attempt++) {
            try {
                $response = Http::connectTimeout(5)
                    ->timeout(20)
                    ->acceptJson()
                    ->withOptions(['allow_redirects' => false])
                    ->get($url);
            } catch (ConnectionException $exception) {
                if ($attempt === 3) {
                    throw new GreenhouseConnectorException('connection_error');
                }

                usleep(250_000 * $attempt);

                continue;
            }

            if ($response->successful()) {
                break;
            }

            $status = $response->status();
            if (! in_array($status, [429, 500, 502, 503, 504], true) || $attempt === 3) {
                throw new GreenhouseConnectorException('http_'.$status);
            }

            if ($status === 429) {
                $retryAfterHeader = $response->header('Retry-After');
                $retryAfter = filter_var(
                    $retryAfterHeader,
                    FILTER_VALIDATE_INT,
                    ['options' => ['min_range' => 0]],
                );

                if ($retryAfterHeader !== null && ($retryAfter === false || $retryAfter > 5)) {
                    throw new GreenhouseConnectorException('rate_limited_retry_later');
                }

                usleep(($retryAfter === false ? 1 : $retryAfter) * 1_000_000);
            } else {
                usleep(1_000_000);
            }
        }

        $payload = $response?->json();
        if (! is_array($payload) || ! isset($payload['jobs']) || ! is_array($payload['jobs'])) {
            throw new GreenhouseConnectorException('invalid_payload');
        }

        return $payload['jobs'];
    }

    private function mapJob(mixed $job, int $sourceId, mixed $syncedAt): ?array
    {
        if (! is_array($job) || ! isset($job['id'], $job['title'], $job['absolute_url'])) {
            return null;
        }

        $providerJobId = (string) $job['id'];
        $title = trim((string) $job['title']);
        $absoluteUrl = (string) $job['absolute_url'];
        $urlParts = parse_url($absoluteUrl);

        if (
            $providerJobId === ''
            || $title === ''
            || strlen($providerJobId) > 120
            || strlen($title) > 500
            || ! filter_var($absoluteUrl, FILTER_VALIDATE_URL)
            || ($urlParts['scheme'] ?? null) !== 'https'
        ) {
            return null;
        }

        $content = isset($job['content']) && is_string($job['content'])
            ? trim(html_entity_decode(strip_tags($job['content']), ENT_QUOTES | ENT_HTML5, 'UTF-8'))
            : null;

        return [
            'source_id' => $sourceId,
            'provider_job_id' => $providerJobId,
            'title' => $title,
            'location' => Str::limit((string) data_get($job, 'location.name', ''), 300, ''),
            'absolute_url' => $absoluteUrl,
            'content_text' => $content === null ? null : Str::limit($content, 12000, ''),
            'departments' => $this->names($job['departments'] ?? []),
            'offices' => $this->names($job['offices'] ?? []),
            'external_updated_at' => $this->parseDate($job['updated_at'] ?? null),
            'synced_at' => $syncedAt,
        ];
    }

    private function names(mixed $items): array
    {
        if (! is_array($items)) {
            return [];
        }

        return array_values(array_filter(array_map(
            static fn (mixed $item): ?string => is_array($item) && isset($item['name'])
                ? Str::limit(trim((string) $item['name']), 160, '')
                : null,
            $items,
        )));
    }

    private function parseDate(mixed $value): ?CarbonImmutable
    {
        if (! is_string($value) || $value === '') {
            return null;
        }

        try {
            return CarbonImmutable::parse($value);
        } catch (\InvalidArgumentException) {
            return null;
        }
    }
}
