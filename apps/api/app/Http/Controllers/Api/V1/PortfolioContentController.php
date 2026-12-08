<?php

namespace App\Http\Controllers\Api\V1;

use App\Http\Controllers\Controller;
use App\Models\PortfolioContentItem;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Validation\Rule;

class PortfolioContentController extends Controller
{
    public function publicIndex(string $section): JsonResponse
    {
        abort_unless(in_array($section, PortfolioContentItem::SECTIONS, true), 404);
        $sectionItems = PortfolioContentItem::query()->where('section', $section);

        return response()->json([
            'items' => (clone $sectionItems)
                ->where('is_published', true)
                ->where('is_deleted', false)
                ->orderBy('sort_order')
                ->orderBy('id')
                ->get()
                ->map(fn (PortfolioContentItem $item): array => $this->itemData($item)),
            'hidden_slugs' => (clone $sectionItems)
                ->where(fn ($query) => $query->where('is_published', false)->orWhere('is_deleted', true))
                ->pluck('slug'),
        ])->header('Cache-Control', 'no-store');
    }

    public function index(Request $request): JsonResponse
    {
        $validated = $request->validate([
            'section' => ['nullable', 'string', Rule::in(PortfolioContentItem::SECTIONS)],
        ]);
        $query = PortfolioContentItem::query()->where('is_deleted', false)->orderBy('section')->orderBy('sort_order')->orderBy('id');
        if (isset($validated['section'])) {
            $query->where('section', $validated['section']);
        }

        return response()->json([
            'items' => $query->get()->map(fn (PortfolioContentItem $item): array => $this->itemData($item)),
        ])->header('Cache-Control', 'no-store, private');
    }

    public function store(Request $request): JsonResponse
    {
        $validated = $request->validate([
            'section' => ['required', 'string', Rule::in(PortfolioContentItem::SECTIONS)],
            'slug' => [
                'required',
                'string',
                'max:160',
                'regex:/^[a-z0-9]+(?:-[a-z0-9]+)*$/',
                Rule::unique('portfolio_content_items', 'slug')
                    ->where('section', $request->input('section'))
                    ->where('is_deleted', false),
            ],
            'content' => ['required', 'array'],
            'is_published' => ['sometimes', 'boolean'],
            'sort_order' => ['sometimes', 'integer', 'min:0', 'max:100000'],
        ]);
        $this->ensureContentSize($validated['content']);
        $validated['created_by'] = $request->user()->id;
        $validated['updated_by'] = $request->user()->id;

        $item = PortfolioContentItem::query()
            ->where('section', $validated['section'])
            ->where('slug', $validated['slug'])
            ->first();
        if ($item?->is_deleted) {
            $item->update([
                ...$validated,
                'is_deleted' => false,
            ]);
            $item->refresh();
        } else {
            $item = PortfolioContentItem::query()->create($validated);
        }

        return response()->json(['item' => $this->itemData($item)], 201)
            ->header('Cache-Control', 'no-store, private');
    }

    public function bootstrap(Request $request): JsonResponse
    {
        $validated = $request->validate([
            'section' => ['required', 'string', Rule::in(PortfolioContentItem::SECTIONS)],
            'items' => ['required', 'array', 'min:1', 'max:300'],
            'items.*.slug' => ['required', 'string', 'max:160', 'regex:/^[a-z0-9]+(?:-[a-z0-9]+)*$/', 'distinct'],
            'items.*.content' => ['required', 'array'],
            'items.*.sort_order' => ['required', 'integer', 'min:0', 'max:100000'],
        ]);
        foreach ($validated['items'] as $item) {
            $this->ensureContentSize($item['content']);
        }

        $items = DB::transaction(function () use ($validated, $request) {
            if (PortfolioContentItem::query()->where('section', $validated['section'])->exists()) {
                return null;
            }

            foreach ($validated['items'] as $item) {
                PortfolioContentItem::query()->create([
                    ...$item,
                    'section' => $validated['section'],
                    'is_published' => true,
                    'created_by' => $request->user()->id,
                    'updated_by' => $request->user()->id,
                ]);
            }

            return PortfolioContentItem::query()
                ->where('section', $validated['section'])
                ->where('is_deleted', false)
                ->orderBy('sort_order')
                ->orderBy('id')
                ->get()
                ->map(fn (PortfolioContentItem $item): array => $this->itemData($item));
        });

        if ($items === null) {
            return response()->json(['seeded' => false, 'message' => 'This section already has content.'], 409);
        }

        return response()->json(['seeded' => true, 'items' => $items], 201)
            ->header('Cache-Control', 'no-store, private');
    }

    public function update(Request $request, PortfolioContentItem $portfolioContent): JsonResponse
    {
        $validated = $request->validate([
            'section' => ['sometimes', 'required', 'string', Rule::in(PortfolioContentItem::SECTIONS)],
            'slug' => [
                'sometimes',
                'required',
                'string',
                'max:160',
                'regex:/^[a-z0-9]+(?:-[a-z0-9]+)*$/',
                Rule::unique('portfolio_content_items', 'slug')
                    ->where('section', $request->input('section', $portfolioContent->section))
                    ->where('is_deleted', false)
                    ->ignore($portfolioContent->id),
            ],
            'content' => ['sometimes', 'required', 'array'],
            'is_published' => ['sometimes', 'boolean'],
            'sort_order' => ['sometimes', 'integer', 'min:0', 'max:100000'],
        ]);
        if (isset($validated['content'])) {
            $this->ensureContentSize($validated['content']);
        }
        $validated['updated_by'] = $request->user()->id;
        $portfolioContent->update($validated);

        return response()->json(['item' => $this->itemData($portfolioContent->refresh())])
            ->header('Cache-Control', 'no-store, private');
    }

    public function destroy(Request $request, PortfolioContentItem $portfolioContent): JsonResponse
    {
        $portfolioContent->update([
            'is_deleted' => true,
            'updated_by' => $request->user()->id,
        ]);

        return response()->json(['deleted' => true])->header('Cache-Control', 'no-store, private');
    }

    private function ensureContentSize(array $content): void
    {
        if (strlen(json_encode($content, JSON_THROW_ON_ERROR)) > 20000) {
            abort(422, 'Content must be 20 KB or smaller.');
        }
    }

    private function itemData(PortfolioContentItem $item): array
    {
        return [
            'id' => $item->id,
            'section' => $item->section,
            'slug' => $item->slug,
            'content' => $item->content,
            'is_published' => $item->is_published,
            'is_deleted' => $item->is_deleted,
            'sort_order' => $item->sort_order,
            'updated_at' => $item->updated_at,
        ];
    }
}
