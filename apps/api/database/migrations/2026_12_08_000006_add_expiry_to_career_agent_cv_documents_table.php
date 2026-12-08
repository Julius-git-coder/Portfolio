<?php

use Carbon\CarbonImmutable;
use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::table('career_agent_cv_documents', function (Blueprint $table): void {
            $table->timestamp('expires_at')->nullable()->index();
        });

        DB::table('career_agent_cv_documents')
            ->whereNull('expires_at')
            ->orderBy('id')
            ->chunkById(500, function ($documents): void {
                foreach ($documents as $document) {
                    if (! is_string($document->created_at)) {
                        throw new RuntimeException('Cannot assign CV retention expiry without a creation timestamp.');
                    }

                    DB::table('career_agent_cv_documents')
                        ->where('id', $document->id)
                        ->update([
                            'expires_at' => CarbonImmutable::parse($document->created_at)->addDays(30),
                        ]);
                }
            });
    }

    public function down(): void
    {
        Schema::table('career_agent_cv_documents', function (Blueprint $table): void {
            $table->dropIndex(['expires_at']);
            $table->dropColumn('expires_at');
        });
    }
};
