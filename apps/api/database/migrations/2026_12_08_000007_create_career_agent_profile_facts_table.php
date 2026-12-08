<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::create('career_agent_profile_facts', function (Blueprint $table): void {
            $table->id();
            $table->string('fact_type', 40)->index();
            $table->text('fact');
            $table->text('evidence_note');
            $table->foreignId('cv_document_id')
                ->nullable()
                ->constrained('career_agent_cv_documents')
                ->cascadeOnDelete();
            $table->boolean('is_verified')->default(false)->index();
            $table->foreignId('created_by')->nullable()->constrained('users')->nullOnDelete();
            $table->foreignId('verified_by')->nullable()->constrained('users')->nullOnDelete();
            $table->timestamp('verified_at')->nullable();
            $table->timestamps();
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('career_agent_profile_facts');
    }
};
