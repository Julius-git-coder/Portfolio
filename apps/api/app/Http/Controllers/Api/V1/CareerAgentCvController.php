<?php

namespace App\Http\Controllers\Api\V1;

use App\Http\Controllers\Controller;
use App\Models\CareerAgentAuditEvent;
use App\Models\CareerAgentCvDocument;
use App\Services\CareerAgent\CareerAgentCvStorage;
use App\Services\CareerAgent\CareerAgentCvTextExtractionException;
use App\Services\CareerAgent\CareerAgentCvTextExtractor;
use App\Services\CareerAgent\CareerAgentProfileOnboardingService;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Http\Response;
use Illuminate\Support\Facades\Crypt;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Storage;
use Illuminate\Support\Str;
use Illuminate\Validation\ValidationException;
use InvalidArgumentException;
use RuntimeException;
use Symfony\Component\HttpFoundation\HeaderUtils;

class CareerAgentCvController extends Controller
{
    public function __construct(private readonly CareerAgentCvStorage $cvStorage) {}

    public function index(Request $request): JsonResponse
    {
        $diskName = $this->privateDiskName();

        return response()->json([
            'documents' => CareerAgentCvDocument::query()
                ->where('user_id', $request->user()->id)
                ->where('storage_disk', $diskName)
                ->where('expires_at', '>', now())
                ->latest('created_at')
                ->get()
                ->map(fn (CareerAgentCvDocument $document): array => $this->documentData($document))
                ->values(),
            'storage_mode' => config("filesystems.disks.{$diskName}.driver") === 'local'
                ? 'development_local'
                : 'private_object_storage',
        ])->header('Cache-Control', 'no-store, private');
    }

    public function store(Request $request): JsonResponse
    {
        $diskName = $this->privateDiskName();
        $validated = $request->validate([
            'name' => ['required', 'string', 'min:1', 'max:100'],
            'file' => ['required', 'file', 'mimes:pdf,docx', 'extensions:pdf,docx', 'max:4096'],
        ]);
        $file = $validated['file'];
        $contents = file_get_contents($file->getRealPath());
        if (! is_string($contents)) {
            throw new RuntimeException('The uploaded CV could not be read.');
        }
        $mimeType = $file->getMimeType();
        if (! is_string($mimeType)) {
            throw new RuntimeException('The uploaded CV type could not be determined.');
        }
        $sizeBytes = strlen($contents);

        $originalFilename = basename(str_replace('\\', '/', $file->getClientOriginalName()));
        $originalFilename = preg_replace('/[\x00-\x1F\x7F]/u', '', $originalFilename) ?? '';
        $originalFilename = mb_substr($originalFilename, 0, 255);
        if ($originalFilename === '') {
            throw ValidationException::withMessages([
                'file' => ['The uploaded file must have a valid filename.'],
            ]);
        }

        $storagePath = 'career-agent/cvs/'.Str::uuid().'.enc';
        $encryptedContents = Crypt::encryptString($contents);

        $document = DB::transaction(function () use (
            $request,
            $validated,
            $mimeType,
            $sizeBytes,
            $originalFilename,
            $diskName,
            $storagePath,
            $encryptedContents,
        ): CareerAgentCvDocument {
            $document = CareerAgentCvDocument::query()->create([
                'user_id' => $request->user()->id,
                'name' => trim($validated['name']),
                'original_filename' => $originalFilename,
                'mime_type' => $mimeType,
                'size_bytes' => $sizeBytes,
                'storage_disk' => $diskName,
                'storage_path' => $storagePath,
                'expires_at' => now()->addDays(config('career_agent.cv_retention_days')),
            ]);

            CareerAgentAuditEvent::query()->create([
                'event_type' => 'cv_uploaded',
                'actor_user_id' => $request->user()->id,
                'new_state' => [
                    'document_id' => $document->id,
                    'mime_type' => $document->mime_type,
                    'size_bytes' => $document->size_bytes,
                ],
            ]);

            $stored = Storage::disk($diskName)->put(
                $storagePath,
                $encryptedContents,
                ['visibility' => 'private'],
            );
            if (! $stored) {
                throw new RuntimeException('Private CV storage failed to accept the uploaded file.');
            }

            return $document;
        });

        return response()->json(['document' => $this->documentData($document)], 201)
            ->header('Cache-Control', 'no-store, private');
    }

    public function download(Request $request, int $cv): Response
    {
        $diskName = $this->privateDiskName();
        $document = CareerAgentCvDocument::query()
            ->where('user_id', $request->user()->id)
            ->whereKey($cv)
            ->where('expires_at', '>', now())
            ->firstOrFail();
        if ($document->storage_disk !== $diskName) {
            abort(503, 'This CV is stored on a disk that is not configured for this environment.');
        }
        $encryptedContents = Storage::disk($document->storage_disk)->get($document->storage_path);
        if (! is_string($encryptedContents)) {
            throw new RuntimeException('The stored CV could not be read.');
        }

        $contents = Crypt::decryptString($encryptedContents);
        CareerAgentAuditEvent::query()->create([
            'event_type' => 'cv_downloaded',
            'actor_user_id' => $request->user()->id,
            'new_state' => ['document_id' => $document->id],
        ]);

        return response($contents, 200, [
            'Cache-Control' => 'no-store, private',
            'Content-Disposition' => HeaderUtils::makeDisposition(
                HeaderUtils::DISPOSITION_ATTACHMENT,
                $document->original_filename,
            ),
            'Content-Length' => (string) $document->size_bytes,
            'Content-Type' => $document->mime_type,
            'X-Content-Type-Options' => 'nosniff',
        ]);
    }

    public function extract(Request $request, int $cv, CareerAgentCvTextExtractor $textExtractor): JsonResponse
    {
        $diskName = $this->privateDiskName();
        $document = CareerAgentCvDocument::query()
            ->where('user_id', $request->user()->id)
            ->whereKey($cv)
            ->where('expires_at', '>', now())
            ->firstOrFail();
        if ($document->storage_disk !== $diskName) {
            abort(503, 'This CV is stored on a disk that is not configured for this environment.');
        }

        $encryptedContents = Storage::disk($document->storage_disk)->get($document->storage_path);
        if (! is_string($encryptedContents)) {
            throw new RuntimeException('The stored CV could not be read.');
        }

        $contents = Crypt::decryptString($encryptedContents);
        try {
            $extraction = $textExtractor->extract($document->mime_type, $contents);
        } catch (CareerAgentCvTextExtractionException $exception) {
            return response()->json(['message' => $exception->getMessage()], 422)
                ->header('Cache-Control', 'no-store, private');
        }

        CareerAgentAuditEvent::query()->create([
            'event_type' => 'cv_text_extracted',
            'actor_user_id' => $request->user()->id,
            'new_state' => [
                'document_id' => $document->id,
                'text_characters' => mb_strlen($extraction['text'], 'UTF-8'),
                'truncated' => $extraction['truncated'],
            ],
        ]);

        return response()->json([
            'document_id' => $document->id,
            ...$extraction,
        ])->header('Cache-Control', 'no-store, private');
    }

    public function createProfileSuggestions(
        Request $request,
        int $cv,
        CareerAgentCvTextExtractor $textExtractor,
        CareerAgentProfileOnboardingService $onboarding,
    ): JsonResponse {
        $diskName = $this->privateDiskName();
        $document = CareerAgentCvDocument::query()
            ->where('user_id', $request->user()->id)
            ->whereKey($cv)
            ->where('expires_at', '>', now())
            ->firstOrFail();
        if ($document->storage_disk !== $diskName) {
            abort(503, 'This CV is stored on a disk that is not configured for this environment.');
        }

        $encryptedContents = Storage::disk($document->storage_disk)->get($document->storage_path);
        if (! is_string($encryptedContents)) {
            throw new RuntimeException('The stored CV could not be read.');
        }

        try {
            $extraction = $textExtractor->extract(
                $document->mime_type,
                Crypt::decryptString($encryptedContents),
            );
        } catch (CareerAgentCvTextExtractionException $exception) {
            return response()->json(['message' => $exception->getMessage()], 422)
                ->header('Cache-Control', 'no-store, private');
        }

        $result = $onboarding->importCv($document, $extraction['text'], $request->user()->id);

        return response()->json([
            'document_id' => $document->id,
            'truncated' => $extraction['truncated'],
            ...$result,
        ])->header('Cache-Control', 'no-store, private');
    }

    public function destroy(Request $request, int $cv): JsonResponse
    {
        $diskName = $this->privateDiskName();
        DB::transaction(function () use ($request, $cv, $diskName): void {
            $document = CareerAgentCvDocument::query()
                ->where('user_id', $request->user()->id)
                ->whereKey($cv)
                ->lockForUpdate()
                ->firstOrFail();
            if ($document->storage_disk !== $diskName) {
                abort(503, 'This CV is stored on a disk that is not configured for this environment.');
            }
            $disk = Storage::disk($diskName);

            CareerAgentAuditEvent::query()->create([
                'event_type' => 'cv_deleted',
                'actor_user_id' => $request->user()->id,
                'new_state' => ['document_id' => $document->id],
            ]);

            if ($disk->exists($document->storage_path) && ! $disk->delete($document->storage_path)) {
                throw new RuntimeException('Private CV storage failed to delete the document.');
            }

            if (! $document->delete()) {
                throw new RuntimeException('CV document metadata could not be deleted.');
            }
        });

        return response()->json(['message' => 'CV document deleted.'])
            ->header('Cache-Control', 'no-store, private');
    }

    private function privateDiskName(): string
    {
        try {
            return $this->cvStorage->privateDiskName();
        } catch (InvalidArgumentException $exception) {
            abort(503, $exception->getMessage());
        }
    }

    private function documentData(CareerAgentCvDocument $document): array
    {
        return [
            'id' => $document->id,
            'name' => $document->name,
            'original_filename' => $document->original_filename,
            'mime_type' => $document->mime_type,
            'size_bytes' => $document->size_bytes,
            'created_at' => $document->created_at,
            'expires_at' => $document->expires_at,
        ];
    }
}
