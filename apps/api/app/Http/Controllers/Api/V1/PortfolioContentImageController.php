<?php

namespace App\Http\Controllers\Api\V1;

use App\Http\Controllers\Controller;
use App\Models\PortfolioContentImage;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Storage;
use Illuminate\Support\Str;
use InvalidArgumentException;
use RuntimeException;
use Symfony\Component\HttpFoundation\StreamedResponse;

class PortfolioContentImageController extends Controller
{
    public function store(Request $request): JsonResponse
    {
        $diskName = $this->imageStorageDisk();
        $validated = $request->validate([
            'file' => [
                'required',
                'image',
                'mimes:jpg,jpeg,png,webp',
                'extensions:jpg,jpeg,png,webp',
                'max:4096',
                'dimensions:max_width=4000,max_height=4000',
            ],
        ]);
        $file = $validated['file'];
        $mimeType = $file->getMimeType();
        $extension = match ($mimeType) {
            'image/jpeg' => 'jpg',
            'image/png' => 'png',
            'image/webp' => 'webp',
            default => abort(422, 'Only JPEG, PNG, and WebP portfolio images are supported.'),
        };
        $uuid = (string) Str::uuid();
        $path = "portfolio-content/images/{$uuid}.{$extension}";
        $contents = file_get_contents($file->getRealPath());
        if (! is_string($contents)) {
            throw new RuntimeException('The portfolio image could not be read.');
        }

        $stored = Storage::disk($diskName)->put($path, $contents);
        if (! $stored) {
            throw new RuntimeException('Portfolio image storage failed to accept the uploaded file.');
        }

        $image = PortfolioContentImage::query()->create([
            'uuid' => $uuid,
            'storage_disk' => $diskName,
            'storage_path' => $path,
            'mime_type' => $mimeType,
            'size_bytes' => $file->getSize(),
            'created_by' => $request->user()->id,
        ]);

        return response()->json(['image' => $this->imageData($image)], 201)
            ->header('Cache-Control', 'no-store, private');
    }

    public function show(string $uuid): StreamedResponse
    {
        $image = PortfolioContentImage::query()->where('uuid', $uuid)->firstOrFail();
        $disk = Storage::disk($image->storage_disk);
        $stream = $disk->readStream($image->storage_path);
        if (! is_resource($stream)) {
            throw new RuntimeException('The stored portfolio image could not be read.');
        }

        $extension = match ($image->mime_type) {
            'image/jpeg' => 'jpg',
            'image/png' => 'png',
            'image/webp' => 'webp',
            default => throw new RuntimeException('The stored portfolio image has an unsupported media type.'),
        };

        return response()->stream(function () use ($stream): void {
            try {
                fpassthru($stream);
            } finally {
                fclose($stream);
            }
        }, 200, [
            'Cache-Control' => 'public, max-age=31536000, immutable',
            'Content-Disposition' => "inline; filename=\"portfolio-image.{$extension}\"",
            'Content-Length' => (string) $image->size_bytes,
            'Content-Type' => $image->mime_type,
            'X-Content-Type-Options' => 'nosniff',
        ]);
    }

    private function imageStorageDisk(): string
    {
        $diskName = config('portfolio_content.image_storage_disk');
        if (! is_string($diskName) || $diskName === '') {
            abort(503, 'Portfolio image uploads are disabled until durable image storage is configured.');
        }

        try {
            Storage::disk($diskName);
        } catch (InvalidArgumentException $exception) {
            abort(503, 'The configured portfolio image storage disk is unavailable.');
        }
        if (! app()->environment('local', 'testing')
            && config("filesystems.disks.{$diskName}.driver") === 'local') {
            abort(503, 'Portfolio image uploads require durable object storage outside local development.');
        }

        return $diskName;
    }

    private function imageData(PortfolioContentImage $image): array
    {
        return [
            'id' => $image->id,
            'url' => "/api/v1/portfolio-content/images/{$image->uuid}",
            'mime_type' => $image->mime_type,
            'size_bytes' => $image->size_bytes,
        ];
    }
}
