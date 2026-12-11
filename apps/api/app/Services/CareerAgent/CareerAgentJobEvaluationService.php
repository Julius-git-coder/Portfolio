<?php

namespace App\Services\CareerAgent;

use App\Models\CareerAgentAuditEvent;
use App\Models\CareerAgentJob;
use App\Models\CareerAgentJobEvaluation;
use App\Models\CareerAgentPolicy;
use App\Models\CareerAgentProfileSkill;
use Illuminate\Support\Facades\DB;

class CareerAgentJobEvaluationService
{
    public function __construct(
        private readonly ExplainableJobMatchEvaluator $evaluator,
        private readonly CareerAgentJobFingerprint $fingerprint,
    ) {}

    public function evaluate(
        CareerAgentJob $job,
        ?int $actorUserId,
        bool $skipIfCurrent = false,
    ): CareerAgentJobEvaluation {
        return DB::transaction(function () use ($actorUserId, $job, $skipIfCurrent): CareerAgentJobEvaluation {
            $job = CareerAgentJob::query()->whereKey($job->id)->lockForUpdate()->firstOrFail();
            $policy = CareerAgentPolicy::query()
                ->where('is_active', true)
                ->orderByDesc('version')
                ->lockForUpdate()
                ->firstOrFail();
            $verifiedSkills = CareerAgentProfileSkill::query()
                ->where('is_verified', true)
                ->orderBy('id')
                ->lockForUpdate()
                ->get()
                ->unique(fn (CareerAgentProfileSkill $fact): string => mb_strtolower(trim($fact->skill), 'UTF-8'))
                ->values();
            $profileSkillsSnapshot = $verifiedSkills->pluck('skill')->all();
            $jobFingerprint = $this->fingerprint->for($job);

            if ($skipIfCurrent) {
                $latestEvaluation = CareerAgentJobEvaluation::query()
                    ->where('job_id', $job->id)
                    ->latest('evaluated_at')
                    ->first();

                if (
                    $latestEvaluation !== null
                    && $latestEvaluation->minimum_match_score === $policy->minimum_match_score
                    && $latestEvaluation->profile_skills_snapshot === $profileSkillsSnapshot
                    && hash_equals($latestEvaluation->job_fingerprint, $jobFingerprint)
                ) {
                    return $latestEvaluation;
                }
            }

            $decision = $this->evaluator->evaluate($job, $verifiedSkills, $policy->minimum_match_score);
            $evaluation = CareerAgentJobEvaluation::query()->create([
                'job_id' => $job->id,
                'score' => $decision->score,
                'minimum_match_score' => $policy->minimum_match_score,
                'policy_version' => $policy->version,
                'job_fingerprint' => $jobFingerprint,
                'profile_skills_snapshot' => $profileSkillsSnapshot,
                'matched_evidence' => $decision->matchedEvidence,
                'missing_skills' => $decision->missingSkills,
                'outcome' => $decision->outcome,
                'submission_state' => 'dry_run_only',
                'created_by' => $actorUserId,
                'evaluated_at' => now(),
            ]);

            CareerAgentAuditEvent::query()->create([
                'event_type' => 'job_dry_run_evaluated',
                'actor_user_id' => $actorUserId,
                'policy_version' => $policy->version,
                'new_state' => [
                    'job_id' => $job->id,
                    'evaluation_id' => $evaluation->id,
                    'score' => $decision->score,
                    'outcome' => $decision->outcome,
                    'submission_state' => 'dry_run_only',
                    'trigger' => $actorUserId === null ? 'scheduled_sync' : 'admin_request',
                ],
            ]);

            return $evaluation;
        });
    }
}
