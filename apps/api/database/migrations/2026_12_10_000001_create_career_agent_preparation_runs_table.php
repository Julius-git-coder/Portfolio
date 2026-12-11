<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::create('career_agent_preparation_runs', function (Blueprint $table): void {
            $table->id();
            $table->foreignId('job_id')->constrained('career_agent_jobs')->cascadeOnDelete();
            $table->foreignId('requested_by')->nullable()->constrained('users')->nullOnDelete();
            $table->string('status', 24)->index();
            $table->string('model', 120)->nullable();
            $table->json('profile_fact_ids')->nullable();
            $table->json('profile_skill_ids')->nullable();
            $table->string('job_fingerprint', 64)->nullable();
            $table->string('profile_fingerprint', 64)->nullable();
            $table->longText('result')->nullable();
            $table->string('error_code', 64)->nullable();
            $table->string('review_status', 24)->nullable()->index();
            $table->foreignId('reviewed_by')->nullable()->constrained('users')->nullOnDelete();
            $table->timestamp('reviewed_at')->nullable();
            $table->timestamp('expires_at')->index();
            $table->timestamps();
            $table->index(['job_id', 'created_at']);
            $table->index(['status', 'created_at']);
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('career_agent_preparation_runs');
    }
};
