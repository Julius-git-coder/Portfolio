<?php

namespace App\Http\Controllers\Api\V1;

use App\Http\Controllers\Controller;
use App\Models\CareerAgentAuditEvent;
use App\Models\CareerAgentCvDocument;
use App\Models\CareerAgentProfileFact;
use App\Services\CareerAgent\CareerAgentCvStorage;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Validation\Rule;
use Illuminate\Validation\ValidationException;
use InvalidArgumentException;

class CareerAgentProfileFactController extends Controller
{
    public function __construct(private readonly CareerAgentCvStorage $cvStorage) {}

    public function index(): JsonResponse
    {
        $facts = CareerAgentProfileFact::query()->latest('id')->get();

        return response()->json([
            'facts' => $facts->map(fn (CareerAgentProfileFact $fact): array => $this->factData($fact)),
            'verified_facts_count' => $facts->where('is_verified', true)->count(),
        ])->header('Cache-Control', 'no-store, private');
    }

    public function store(Request $request): JsonResponse
    {
        $validated = $request->validate([
            'fact_type' => ['required', 'string', Rule::in(CareerAgentProfileFact::FACT_TYPES)],
            'fact' => ['required', 'string', 'max:2000'],
            'evidence_note' => ['required', 'string', 'max:500'],
            'cv_document_id' => ['nullable', 'integer', 'exists:career_agent_cv_documents,id'],
        ]);
        $validated['fact'] = trim($validated['fact']);
        $validated['evidence_note'] = trim($validated['evidence_note']);

        if ($validated['fact'] === '' || $validated['evidence_note'] === '') {
            throw ValidationException::withMessages([
                $validated['fact'] === '' ? 'fact' : 'evidence_note' => ['A fact and evidence reference are required.'],
            ]);
        }

        $profileFact = DB::transaction(function () use ($validated, $request): CareerAgentProfileFact {
            $cvDocumentId = $validated['cv_document_id'] ?? null;
            if ($cvDocumentId !== null) {
                $this->findActiveCvDocument($request, $cvDocumentId, lock: true);
            }

            $profileFact = CareerAgentProfileFact::query()->create([
                'fact_type' => $validated['fact_type'],
                'fact' => $validated['fact'],
                'evidence_note' => $validated['evidence_note'],
                'cv_document_id' => $cvDocumentId,
                'created_by' => $request->user()->id,
                'is_verified' => false,
            ]);

            CareerAgentAuditEvent::query()->create([
                'event_type' => 'profile_fact_added',
                'actor_user_id' => $request->user()->id,
                'new_state' => [
                    'fact_id' => $profileFact->id,
                    'fact_type' => $profileFact->fact_type,
                    'cv_document_id' => $profileFact->cv_document_id,
                    'is_verified' => false,
                ],
            ]);

            return $profileFact;
        });

        return response()->json(['fact' => $this->factData($profileFact)], 201)
            ->header('Cache-Control', 'no-store, private');
    }

    public function update(Request $request, CareerAgentProfileFact $profileFact): JsonResponse
    {
        $validated = $request->validate([
            'is_verified' => ['required', 'boolean'],
            'evidence_note' => ['required', 'string', 'max:500'],
        ]);
        $validated['evidence_note'] = trim($validated['evidence_note']);
        if ($validated['evidence_note'] === '') {
            throw ValidationException::withMessages([
                'evidence_note' => ['An evidence reference is required.'],
            ]);
        }

        $profileFact = DB::transaction(function () use ($profileFact, $validated, $request): CareerAgentProfileFact {
            $profileFact = CareerAgentProfileFact::query()
                ->whereKey($profileFact->id)
                ->lockForUpdate()
                ->firstOrFail();

            if ($validated['is_verified'] && $profileFact->cv_document_id !== null) {
                $this->findActiveCvDocument($request, $profileFact->cv_document_id, lock: true);
            }

            $previousState = [
                'fact_id' => $profileFact->id,
                'fact_type' => $profileFact->fact_type,
                'is_verified' => $profileFact->is_verified,
            ];
            $profileFact->update([
                'is_verified' => $validated['is_verified'],
                'evidence_note' => $validated['evidence_note'],
                'verified_by' => $validated['is_verified'] ? $request->user()->id : null,
                'verified_at' => $validated['is_verified'] ? now() : null,
            ]);

            CareerAgentAuditEvent::query()->create([
                'event_type' => $validated['is_verified'] ? 'profile_fact_verified' : 'profile_fact_unverified',
                'actor_user_id' => $request->user()->id,
                'previous_state' => $previousState,
                'new_state' => [
                    'fact_id' => $profileFact->id,
                    'fact_type' => $profileFact->fact_type,
                    'is_verified' => $validated['is_verified'],
                ],
            ]);

            return $profileFact->refresh();
        });

        return response()->json(['fact' => $this->factData($profileFact)])
            ->header('Cache-Control', 'no-store, private');
    }

    public function destroy(Request $request, CareerAgentProfileFact $profileFact): JsonResponse
    {
        DB::transaction(function () use ($profileFact, $request): void {
            $profileFact = CareerAgentProfileFact::query()
                ->whereKey($profileFact->id)
                ->lockForUpdate()
                ->firstOrFail();

            CareerAgentAuditEvent::query()->create([
                'event_type' => 'profile_fact_removed',
                'actor_user_id' => $request->user()->id,
                'new_state' => [
                    'fact_id' => $profileFact->id,
                    'fact_type' => $profileFact->fact_type,
                    'is_verified' => $profileFact->is_verified,
                ],
            ]);
            $profileFact->delete();
        });

        return response()->json(['deleted' => true])->header('Cache-Control', 'no-store, private');
    }

    private function findActiveCvDocument(Request $request, int $cvDocumentId, bool $lock = false): CareerAgentCvDocument
    {
        $query = CareerAgentCvDocument::query()
            ->where('user_id', $request->user()->id)
            ->where('expires_at', '>', now())
            ->whereKey($cvDocumentId);
        if ($lock) {
            $query->lockForUpdate();
        }
        $document = $query->first();

        if (! $document) {
            throw ValidationException::withMessages([
                'cv_document_id' => ['The selected CV source is not available to this administrator.'],
            ]);
        }

        try {
            $diskName = $this->cvStorage->privateDiskName();
        } catch (InvalidArgumentException $exception) {
            abort(503, $exception->getMessage());
        }
        if ($document->storage_disk !== $diskName) {
            abort(503, 'The selected CV source is stored on a disk that is not configured for this environment.');
        }

        return $document;
    }

    private function factData(CareerAgentProfileFact $fact): array
    {
        return [
            'id' => $fact->id,
            'fact_type' => $fact->fact_type,
            'fact' => $fact->fact,
            'evidence_note' => $fact->evidence_note,
            'cv_document_id' => $fact->cv_document_id,
            'is_verified' => $fact->is_verified,
            'verified_at' => $fact->verified_at,
            'created_at' => $fact->created_at,
        ];
    }
}
