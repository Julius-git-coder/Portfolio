<?php

namespace App\Services\CareerAgent;

use App\Models\CareerAgentProfileFact;
use App\Models\CareerAgentProfileSkill;
use Illuminate\Database\Eloquent\Collection;

class CareerAgentPreparationFingerprint
{
    public function currentProfile(): string
    {
        return $this->profile(
            CareerAgentProfileFact::query()->where('is_verified', true)->orderBy('id')->get(),
            CareerAgentProfileSkill::query()->where('is_verified', true)->orderBy('id')->get(),
        );
    }

    public function profile(Collection $facts, Collection $skills): string
    {
        $profile = [
            'facts' => $facts->map(fn (CareerAgentProfileFact $fact): array => [
                'id' => $fact->id,
                'type' => $fact->fact_type,
                'fact' => $fact->fact,
            ])->values()->all(),
            'skills' => $skills->map(fn (CareerAgentProfileSkill $skill): array => [
                'id' => $skill->id,
                'skill' => $skill->skill,
            ])->values()->all(),
        ];

        return hash_hmac('sha256', json_encode(
            $profile,
            JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES | JSON_THROW_ON_ERROR,
        ), (string) config('app.key'));
    }
}
