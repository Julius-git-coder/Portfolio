<?php

namespace App\Http\Controllers\Api\V1;

use App\Http\Controllers\Controller;
use App\Models\CareerAgentAuditEvent;
use App\Models\CareerAgentProfileSkill;
use App\Services\CareerAgent\CareerAgentProfileOnboardingService;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;

class CareerAgentProfileController extends Controller
{
    public function index(): JsonResponse
    {
        $skills = CareerAgentProfileSkill::query()->latest('id')->get();

        return response()->json([
            'skills' => $skills->map(fn (CareerAgentProfileSkill $skill): array => $this->skillData($skill)),
            'verified_skills_count' => $skills->where('is_verified', true)->count(),
        ])->header('Cache-Control', 'no-store, private');
    }

    public function store(Request $request): JsonResponse
    {
        $validated = $request->validate([
            'skill' => ['required', 'string', 'max:100'],
            'evidence_note' => ['required', 'string', 'max:500'],
        ]);
        $skillName = trim($validated['skill']);
        $evidenceNote = trim($validated['evidence_note']);

        if ($skillName === '' || $evidenceNote === '') {
            $errors = [];
            if ($skillName === '') {
                $errors['skill'] = ['The skill field is required.'];
            }
            if ($evidenceNote === '') {
                $errors['evidence_note'] = ['The evidence reference is required.'];
            }

            return response()->json([
                'message' => 'A skill and evidence reference are required.',
                'errors' => $errors,
            ], 422);
        }

        $duplicate = CareerAgentProfileSkill::query()
            ->whereRaw('LOWER(skill) = ?', [mb_strtolower($skillName, 'UTF-8')])
            ->exists();

        if ($duplicate) {
            return response()->json([
                'message' => 'This skill is already in the profile.',
                'errors' => ['skill' => ['Add a skill only once.']],
            ], 422);
        }

        $skill = DB::transaction(function () use ($evidenceNote, $skillName, $request): CareerAgentProfileSkill {
            $skill = CareerAgentProfileSkill::query()->create([
                'skill' => $skillName,
                'evidence_note' => $evidenceNote,
                'created_by' => $request->user()->id,
                'is_verified' => false,
            ]);

            CareerAgentAuditEvent::query()->create([
                'event_type' => 'profile_skill_added',
                'actor_user_id' => $request->user()->id,
                'new_state' => [
                    'skill_id' => $skill->id,
                    'is_verified' => false,
                ],
            ]);

            return $skill;
        });

        return response()->json(['skill' => $this->skillData($skill)], 201)
            ->header('Cache-Control', 'no-store, private');
    }

    public function importPortfolio(Request $request, CareerAgentProfileOnboardingService $onboarding): JsonResponse
    {
        $validated = $request->validate([
            'experience' => ['sometimes', 'array', 'max:100'],
            'experience.*.slug' => ['required', 'string', 'max:160', 'regex:/^[a-z0-9]+(?:-[a-z0-9]+)*$/'],
            'experience.*.fact' => ['required', 'string', 'max:2000'],
            'projects' => ['sometimes', 'array', 'max:100'],
            'projects.*.slug' => ['required', 'string', 'max:160', 'regex:/^[a-z0-9]+(?:-[a-z0-9]+)*$/'],
            'projects.*.fact' => ['required', 'string', 'max:2000'],
            'skills' => ['sometimes', 'array', 'max:100'],
            'skills.*.slug' => ['required', 'string', 'max:160', 'regex:/^[a-z0-9]+(?:-[a-z0-9]+)*$/'],
            'skills.*.skill' => ['required', 'string', 'max:100'],
        ]);
        $experience = $validated['experience'] ?? [];
        $projects = $validated['projects'] ?? [];
        $skills = $validated['skills'] ?? [];
        if ($experience === [] && $projects === [] && $skills === []) {
            return response()->json([
                'message' => 'No public portfolio items were provided for import.',
            ], 422)->header('Cache-Control', 'no-store, private');
        }

        $result = $onboarding->importPortfolio(
            $request->user()->id,
            $experience,
            $projects,
            $skills,
        );

        return response()->json($result)->header('Cache-Control', 'no-store, private');
    }

    public function update(Request $request, CareerAgentProfileSkill $profileSkill): JsonResponse
    {
        $validated = $request->validate([
            'is_verified' => ['required', 'boolean'],
            'evidence_note' => ['required', 'string', 'max:500'],
        ]);
        $validated['evidence_note'] = trim($validated['evidence_note']);
        if ($validated['evidence_note'] === '') {
            return response()->json([
                'message' => 'An evidence reference is required.',
                'errors' => ['evidence_note' => ['The evidence reference is required.']],
            ], 422);
        }
        $profileSkill = DB::transaction(function () use ($profileSkill, $validated, $request): CareerAgentProfileSkill {
            $profileSkill = CareerAgentProfileSkill::query()
                ->whereKey($profileSkill->id)
                ->lockForUpdate()
                ->firstOrFail();
            $previousState = [
                'skill_id' => $profileSkill->id,
                'is_verified' => $profileSkill->is_verified,
            ];

            $profileSkill->update([
                ...$validated,
                'verified_by' => $validated['is_verified'] ? $request->user()->id : null,
                'verified_at' => $validated['is_verified'] ? now() : null,
            ]);

            CareerAgentAuditEvent::query()->create([
                'event_type' => $validated['is_verified'] ? 'profile_skill_verified' : 'profile_skill_unverified',
                'actor_user_id' => $request->user()->id,
                'previous_state' => $previousState,
                'new_state' => [
                    'skill_id' => $profileSkill->id,
                    'is_verified' => $validated['is_verified'],
                ],
            ]);

            return $profileSkill->refresh();
        });

        return response()->json(['skill' => $this->skillData($profileSkill)])
            ->header('Cache-Control', 'no-store, private');
    }

    public function destroy(Request $request, CareerAgentProfileSkill $profileSkill): JsonResponse
    {
        DB::transaction(function () use ($profileSkill, $request): void {
            $profileSkill = CareerAgentProfileSkill::query()
                ->whereKey($profileSkill->id)
                ->lockForUpdate()
                ->firstOrFail();
            CareerAgentAuditEvent::query()->create([
                'event_type' => 'profile_skill_removed',
                'actor_user_id' => $request->user()->id,
                'new_state' => [
                    'skill_id' => $profileSkill->id,
                    'was_verified' => $profileSkill->is_verified,
                ],
            ]);
            $profileSkill->delete();
        });

        return response()->json(['deleted' => true])->header('Cache-Control', 'no-store, private');
    }

    private function skillData(CareerAgentProfileSkill $skill): array
    {
        return [
            'id' => $skill->id,
            'skill' => $skill->skill,
            'evidence_note' => $skill->evidence_note,
            'is_verified' => $skill->is_verified,
            'verified_at' => $skill->verified_at,
            'created_at' => $skill->created_at,
        ];
    }
}
