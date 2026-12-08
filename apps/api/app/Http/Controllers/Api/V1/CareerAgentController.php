<?php

namespace App\Http\Controllers\Api\V1;

use App\Http\Controllers\Controller;
use App\Models\CareerAgentAuditEvent;
use App\Models\CareerAgentControl;
use App\Models\CareerAgentPolicy;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Validation\Rule;

class CareerAgentController extends Controller
{
    public function show(): JsonResponse
    {
        $policy = $this->activePolicy();
        $control = $this->control();
        $cvStorageDisk = config('career_agent.cv_storage_disk');
        $cvStorageConfig = is_string($cvStorageDisk)
            ? config("filesystems.disks.{$cvStorageDisk}")
            : null;
        $cvBlocker = ! is_array($cvStorageConfig) || ! isset($cvStorageConfig['driver'])
            ? 'Private CV storage is not configured.'
            : ($cvStorageConfig['driver'] === 'local'
                ? 'Production private object storage is not configured for CVs.'
                : 'CV-grounded document selection and verified application answers are not implemented.');

        return response()->json([
            'policy' => $this->policyData($policy),
            'controls' => $this->controlData($control),
            'execution' => [
                'ready' => false,
                'blockers' => [
                    'No permitted application-submission adapter is connected.',
                    $cvBlocker,
                    'The background scheduler and agent worker are not configured.',
                ],
            ],
        ])->header('Cache-Control', 'no-store, private');
    }

    public function updatePolicy(Request $request): JsonResponse
    {
        $validated = $request->validate([
            'minimum_match_score' => ['required', 'integer', 'between:0,100'],
            'minimum_employer_verification' => [
                'required',
                Rule::in(['verified_only', 'verified_or_sufficiently_evidenced']),
            ],
            'maximum_applications_per_day' => ['required', 'integer', 'between:1,50'],
            'duplicate_prevention_enabled' => ['required', 'accepted'],
            'automatic_cv_selection_enabled' => ['required', 'boolean'],
            'automatic_cover_letter_generation_enabled' => ['required', 'boolean'],
            'automatic_submission_enabled' => ['required', 'boolean'],
            'sensitive_question_handling' => ['required', Rule::in(['manual_exception'])],
            'unsupported_method_handling' => ['required', Rule::in(['manual_exception'])],
            'whatsapp_alerts_enabled' => ['required', 'boolean'],
            'email_alerts_enabled' => ['required', 'boolean'],
        ]);

        $policy = DB::transaction(function () use ($validated, $request): CareerAgentPolicy {
            $current = $this->activePolicy(lock: true);
            $version = ((int) CareerAgentPolicy::query()->max('version')) + 1;
            $previousState = $this->policyData($current);

            $current->update(['is_active' => false]);
            $next = CareerAgentPolicy::query()->create([
                ...$validated,
                'version' => $version,
                'is_active' => true,
                'created_by' => $request->user()->id,
            ]);

            CareerAgentAuditEvent::query()->create([
                'event_type' => 'policy_updated',
                'actor_user_id' => $request->user()->id,
                'policy_version' => $next->version,
                'previous_state' => $previousState,
                'new_state' => $this->policyData($next),
            ]);

            return $next;
        });

        return response()->json(['policy' => $this->policyData($policy)])
            ->header('Cache-Control', 'no-store, private');
    }

    public function updateControls(Request $request): JsonResponse
    {
        $validated = $request->validate([
            'is_paused' => ['required', 'boolean'],
            'emergency_stop' => ['required', 'boolean'],
        ]);

        $controls = DB::transaction(function () use ($validated, $request): CareerAgentControl {
            $current = $this->control(lock: true);
            $previousState = $this->controlData($current);
            $current->update($validated);

            CareerAgentAuditEvent::query()->create([
                'event_type' => 'controls_updated',
                'actor_user_id' => $request->user()->id,
                'policy_version' => $this->activePolicy()->version,
                'previous_state' => $previousState,
                'new_state' => $this->controlData($current->refresh()),
            ]);

            return $current;
        });

        return response()->json(['controls' => $this->controlData($controls)])
            ->header('Cache-Control', 'no-store, private');
    }

    private function activePolicy(bool $lock = false): CareerAgentPolicy
    {
        $query = CareerAgentPolicy::query()->where('is_active', true)->orderByDesc('version');

        if ($lock) {
            $query->lockForUpdate();
        }

        return $query->firstOrFail();
    }

    private function control(bool $lock = false): CareerAgentControl
    {
        $query = CareerAgentControl::query()->whereKey(1);

        if ($lock) {
            $query->lockForUpdate();
        }

        return $query->firstOrFail();
    }

    private function policyData(CareerAgentPolicy $policy): array
    {
        return [
            'version' => $policy->version,
            'minimum_match_score' => $policy->minimum_match_score,
            'minimum_employer_verification' => $policy->minimum_employer_verification,
            'maximum_applications_per_day' => $policy->maximum_applications_per_day,
            'duplicate_prevention_enabled' => $policy->duplicate_prevention_enabled,
            'automatic_cv_selection_enabled' => $policy->automatic_cv_selection_enabled,
            'automatic_cover_letter_generation_enabled' => $policy->automatic_cover_letter_generation_enabled,
            'automatic_submission_enabled' => $policy->automatic_submission_enabled,
            'sensitive_question_handling' => $policy->sensitive_question_handling,
            'unsupported_method_handling' => $policy->unsupported_method_handling,
            'whatsapp_alerts_enabled' => $policy->whatsapp_alerts_enabled,
            'email_alerts_enabled' => $policy->email_alerts_enabled,
            'updated_at' => $policy->updated_at,
        ];
    }

    private function controlData(CareerAgentControl $control): array
    {
        return [
            'is_paused' => $control->is_paused,
            'emergency_stop' => $control->emergency_stop,
            'updated_at' => $control->updated_at,
        ];
    }
}
