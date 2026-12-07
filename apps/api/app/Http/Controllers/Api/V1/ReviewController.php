<?php

namespace App\Http\Controllers\Api\V1;

use App\Http\Controllers\Controller;
use App\Models\Review;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;

class ReviewController extends Controller
{
    public function index(): JsonResponse
    {
        return response()->json(
            Review::query()->orderByDesc('date')->limit(50)->get()
        );
    }

    public function adminIndex(): JsonResponse
    {
        return response()->json(
            Review::query()->orderByDesc('date')->get()
        )->header('Cache-Control', 'no-store, private');
    }

    public function store(Request $request): JsonResponse
    {
        $validated = $request->validate([
            'name' => ['required', 'string', 'min:1', 'max:100'],
            'role' => ['nullable', 'string', 'max:100'],
            'rating' => ['required', 'integer', 'between:1,5'],
            'text' => ['required', 'string', 'min:1', 'max:1000'],
        ]);
        $validated['role'] = trim((string) ($validated['role'] ?? '')) ?: 'Client';
        $validated['date'] = now();

        $review = Review::query()->create($validated);

        return response()->json($review, 201);
    }

    public function destroy(Review $review): JsonResponse
    {
        $review->delete();

        return response()->json(['message' => 'Review deleted.']);
    }
}
