<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::create('portfolio_content_images', function (Blueprint $table): void {
            $table->id();
            $table->uuid('uuid')->unique();
            $table->string('storage_disk', 100);
            $table->string('storage_path', 500)->unique();
            $table->string('mime_type', 40);
            $table->unsignedInteger('size_bytes');
            $table->foreignId('created_by')->nullable()->constrained('users')->nullOnDelete();
            $table->timestamps();
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('portfolio_content_images');
    }
};
