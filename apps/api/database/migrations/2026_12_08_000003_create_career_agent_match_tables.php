<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::create('career_agent_profile_skills', function (Blueprint $table): void {
            $table->id();
            $table->string('skill', 100);
            $table->text('evidence_note');
            $table->boolean('is_verified')->default(false)->index();
            $table->foreignId('created_by')->nullable()->constrained('users')->nullOnDelete();
            $table->foreignId('verified_by')->nullable()->constrained('users')->nullOnDelete();
            $table->timestamp('verified_at')->nullable();
            $table->timestamps();
        });

        Schema::create('career_agent_job_evaluations', function (Blueprint $table): void {
            $table->id();
            $table->foreignId('job_id')->constrained('career_agent_jobs')->cascadeOnDelete();
            $table->unsignedTinyInteger('score')->nullable();
            $table->unsignedTinyInteger('minimum_match_score');
            $table->unsignedInteger('policy_version');
            $table->string('job_fingerprint', 64);
            $table->json('profile_skills_snapshot');
            $table->json('matched_evidence');
            $table->json('missing_skills');
            $table->string('outcome', 48);
            $table->string('submission_state', 32)->default('dry_run_only');
            $table->foreignId('created_by')->nullable()->constrained('users')->nullOnDelete();
            $table->timestamp('evaluated_at');
            $table->timestamps();
            $table->index(['job_id', 'evaluated_at']);
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('career_agent_job_evaluations');
        Schema::dropIfExists('career_agent_profile_skills');
    }
};
