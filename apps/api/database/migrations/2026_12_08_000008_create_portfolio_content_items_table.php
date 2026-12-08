<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::create('portfolio_content_items', function (Blueprint $table): void {
            $table->id();
            $table->string('section', 40);
            $table->string('slug', 160);
            $table->json('content');
            $table->boolean('is_published')->default(true)->index();
            $table->boolean('is_deleted')->default(false);
            $table->unsignedInteger('sort_order')->default(0);
            $table->foreignId('created_by')->nullable()->constrained('users')->nullOnDelete();
            $table->foreignId('updated_by')->nullable()->constrained('users')->nullOnDelete();
            $table->timestamps();
            $table->unique(['section', 'slug']);
            $table->index(['section', 'is_published', 'is_deleted', 'sort_order']);
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('portfolio_content_items');
    }
};
