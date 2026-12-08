<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::create('career_agent_sources', function (Blueprint $table): void {
            $table->id();
            $table->string('provider', 32)->default('greenhouse');
            $table->string('company_name', 160);
            $table->string('board_token', 120)->unique();
            $table->text('permission_notes')->nullable();
            $table->boolean('is_enabled')->default(true);
            $table->string('health_status', 24)->default('unknown');
            $table->timestamp('last_synced_at')->nullable();
            $table->string('last_sync_error', 64)->nullable();
            $table->timestamps();
            $table->index(['provider', 'is_enabled']);
        });

        Schema::create('career_agent_jobs', function (Blueprint $table): void {
            $table->id();
            $table->foreignId('source_id')->constrained('career_agent_sources')->cascadeOnDelete();
            $table->string('provider_job_id', 120);
            $table->string('title', 500);
            $table->string('location', 300)->nullable();
            $table->text('absolute_url');
            $table->text('content_text')->nullable();
            $table->json('departments')->nullable();
            $table->json('offices')->nullable();
            $table->timestamp('external_updated_at')->nullable();
            $table->timestamp('synced_at');
            $table->timestamps();
            $table->unique(['source_id', 'provider_job_id']);
            $table->index(['source_id', 'external_updated_at']);
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('career_agent_jobs');
        Schema::dropIfExists('career_agent_sources');
    }
};
