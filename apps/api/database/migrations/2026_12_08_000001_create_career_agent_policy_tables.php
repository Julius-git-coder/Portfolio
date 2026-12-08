<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::create('career_agent_policies', function (Blueprint $table): void {
            $table->id();
            $table->unsignedInteger('version')->unique();
            $table->unsignedTinyInteger('minimum_match_score')->default(80);
            $table->string('minimum_employer_verification', 48)
                ->default('verified_or_sufficiently_evidenced');
            $table->unsignedSmallInteger('maximum_applications_per_day')->default(10);
            $table->boolean('duplicate_prevention_enabled')->default(true);
            $table->boolean('automatic_cv_selection_enabled')->default(true);
            $table->boolean('automatic_cover_letter_generation_enabled')->default(true);
            $table->boolean('automatic_submission_enabled')->default(true);
            $table->string('sensitive_question_handling', 32)->default('manual_exception');
            $table->string('unsupported_method_handling', 32)->default('manual_exception');
            $table->boolean('whatsapp_alerts_enabled')->default(true);
            $table->boolean('email_alerts_enabled')->default(true);
            $table->boolean('is_active')->default(false)->index();
            $table->foreignId('created_by')->nullable()->constrained('users')->nullOnDelete();
            $table->timestamps();
        });

        Schema::create('career_agent_controls', function (Blueprint $table): void {
            $table->id();
            $table->boolean('is_paused')->default(false);
            $table->boolean('emergency_stop')->default(false);
            $table->timestamps();
        });

        Schema::create('career_agent_audit_events', function (Blueprint $table): void {
            $table->id();
            $table->string('event_type', 64);
            $table->foreignId('actor_user_id')->nullable()->constrained('users')->nullOnDelete();
            $table->unsignedInteger('policy_version')->nullable();
            $table->json('previous_state')->nullable();
            $table->json('new_state');
            $table->string('reason', 500)->nullable();
            $table->timestamps();
            $table->index(['event_type', 'created_at']);
        });

        $now = now();

        DB::table('career_agent_policies')->insert([
            'version' => 1,
            'minimum_match_score' => 80,
            'minimum_employer_verification' => 'verified_or_sufficiently_evidenced',
            'maximum_applications_per_day' => 10,
            'duplicate_prevention_enabled' => true,
            'automatic_cv_selection_enabled' => true,
            'automatic_cover_letter_generation_enabled' => true,
            'automatic_submission_enabled' => true,
            'sensitive_question_handling' => 'manual_exception',
            'unsupported_method_handling' => 'manual_exception',
            'whatsapp_alerts_enabled' => true,
            'email_alerts_enabled' => true,
            'is_active' => true,
            'created_at' => $now,
            'updated_at' => $now,
        ]);

        DB::table('career_agent_controls')->insert([
            'id' => 1,
            'is_paused' => false,
            'emergency_stop' => false,
            'created_at' => $now,
            'updated_at' => $now,
        ]);
    }

    public function down(): void
    {
        Schema::dropIfExists('career_agent_audit_events');
        Schema::dropIfExists('career_agent_controls');
        Schema::dropIfExists('career_agent_policies');
    }
};
