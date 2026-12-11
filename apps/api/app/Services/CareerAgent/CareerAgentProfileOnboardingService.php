<?php

namespace App\Services\CareerAgent;

use App\Models\CareerAgentAuditEvent;
use App\Models\CareerAgentCvDocument;
use App\Models\CareerAgentProfileFact;
use App\Models\CareerAgentProfileSkill;
use Illuminate\Support\Facades\DB;

class CareerAgentProfileOnboardingService
{
    private const MAX_CV_FACTS = 50;

    private const MAX_CV_SKILLS = 100;

    private const SECTION_TYPES = [
        'professional experience' => 'employment',
        'work experience' => 'employment',
        'employment history' => 'employment',
        'work history' => 'employment',
        'experience' => 'employment',
        'education' => 'education',
        'academic background' => 'education',
        'certifications' => 'certification',
        'certificates' => 'certification',
        'projects' => 'project',
        'selected projects' => 'project',
        'personal projects' => 'project',
        'achievements' => 'achievement',
        'awards' => 'achievement',
    ];

    private const SKILLS_HEADINGS = [
        'skills',
        'technical skills',
        'technologies',
        'technical toolkit',
    ];

    public function __construct(private readonly CareerAgentInputSanitizer $sanitizer) {}

    /**
     * @return array{facts_added: int, skills_added: int, duplicates_skipped: int}
     */
    public function importCv(CareerAgentCvDocument $document, string $text, int $actorId): array
    {
        $facts = [];
        $skills = [];
        $section = null;
        $sectionLabel = '';

        foreach (preg_split('/\R/u', $text) ?: [] as $offset => $rawLine) {
            $line = trim($rawLine);
            if ($line === '') {
                continue;
            }

            $lineNumber = $offset + 1;
            $heading = $this->sectionHeading($line);
            if ($heading !== null) {
                [$section, $sectionLabel, $inlineText] = $heading;
                $line = $inlineText;
                if ($line === '') {
                    continue;
                }
            }
            if ($section === null) {
                continue;
            }

            if ($section === 'skills') {
                foreach (preg_split('/[,;|•]+/u', $line) ?: [] as $rawSkill) {
                    $skill = trim($this->sanitizer->redactContactDetails($rawSkill));
                    if ($this->isUseful($skill, 100)) {
                        $skills[] = [
                            'skill' => $skill,
                            'evidence_note' => "CV document {$document->id} - {$sectionLabel} - line {$lineNumber}",
                        ];
                    }
                    if (count($skills) >= self::MAX_CV_SKILLS) {
                        break 2;
                    }
                }

                continue;
            }

            $fact = preg_replace('/^(?:[-*•]|\d+[.)])\s*/u', '', $line) ?? $line;
            $fact = trim($this->sanitizer->redactContactDetails($fact));
            if ($this->isUseful($fact, 2000)) {
                $facts[] = [
                    'fact_type' => $section,
                    'fact' => $fact,
                    'evidence_note' => "CV document {$document->id} - {$sectionLabel} - line {$lineNumber}",
                    'cv_document_id' => $document->id,
                ];
            }

            if (count($facts) >= self::MAX_CV_FACTS) {
                break;
            }
        }

        return $this->persistCandidates($actorId, $facts, $skills, 'cv', $document->id);
    }

    /**
     * @param  array<int, array{slug: string, fact: string}>  $experiences
     * @param  array<int, array{slug: string, fact: string}>  $projects
     * @param  array<int, array{slug: string, skill: string}>  $skills
     * @return array{facts_added: int, skills_added: int, duplicates_skipped: int}
     */
    public function importPortfolio(int $actorId, array $experiences, array $projects, array $skills): array
    {
        $facts = [];
        foreach ($experiences as $experience) {
            $facts[] = [
                'fact_type' => 'employment',
                'fact' => $experience['fact'],
                'evidence_note' => "Public UserView portfolio - experience - {$experience['slug']}",
                'cv_document_id' => null,
            ];
        }
        foreach ($projects as $project) {
            $facts[] = [
                'fact_type' => 'project',
                'fact' => $project['fact'],
                'evidence_note' => "Public UserView portfolio - projects - {$project['slug']}",
                'cv_document_id' => null,
            ];
        }

        $profileSkills = array_map(fn (array $skill): array => [
            'skill' => $skill['skill'],
            'evidence_note' => "Public UserView portfolio - skills - {$skill['slug']}",
        ], $skills);

        return $this->persistCandidates($actorId, $facts, $profileSkills, 'portfolio');
    }

    private function sectionHeading(string $line): ?array
    {
        $normalized = mb_strtolower(trim($line, " \t\n\r\0\x0B:.-"), 'UTF-8');
        $inlineText = '';
        if (preg_match('/^([^:]{2,60})\s*:\s*(.+)$/u', $line, $matches) === 1) {
            $normalized = mb_strtolower(trim($matches[1]), 'UTF-8');
            $inlineText = trim($matches[2]);
        }

        if (isset(self::SECTION_TYPES[$normalized])) {
            return [self::SECTION_TYPES[$normalized], ucfirst($normalized), $inlineText];
        }
        if (in_array($normalized, self::SKILLS_HEADINGS, true)) {
            return ['skills', ucfirst($normalized), $inlineText];
        }

        return null;
    }

    private function isUseful(string $text, int $maxLength): bool
    {
        return $text !== ''
            && mb_strlen($text, 'UTF-8') <= $maxLength
            && mb_strlen(str_replace('[redacted]', '', $text), 'UTF-8') >= 2;
    }

    /**
     * @param  array<int, array{fact_type: string, fact: string, evidence_note: string, cv_document_id?: int|null}>  $facts
     * @param  array<int, array{skill: string, evidence_note: string}>  $skills
     * @return array{facts_added: int, skills_added: int, duplicates_skipped: int}
     */
    private function persistCandidates(
        int $actorId,
        array $facts,
        array $skills,
        string $source,
        ?int $cvDocumentId = null,
    ): array {
        return DB::transaction(function () use ($actorId, $cvDocumentId, $facts, $skills, $source): array {
            $existingFactSignatures = CareerAgentProfileFact::query()
                ->lockForUpdate()
                ->get()
                ->mapWithKeys(fn (CareerAgentProfileFact $fact): array => [
                    $this->factSignature($fact->fact_type, $fact->fact) => true,
                ])
                ->all();
            $existingSkills = CareerAgentProfileSkill::query()
                ->lockForUpdate()
                ->get()
                ->mapWithKeys(fn (CareerAgentProfileSkill $skill): array => [
                    $this->textSignature($skill->skill) => true,
                ])
                ->all();

            $factIds = [];
            $skillIds = [];
            $duplicatesSkipped = 0;
            foreach ($facts as $candidate) {
                $text = trim($this->sanitizer->redactContactDetails($candidate['fact']));
                $signature = $this->factSignature($candidate['fact_type'], $text);
                if (! $this->isUseful($text, 2000) || isset($existingFactSignatures[$signature])) {
                    $duplicatesSkipped++;

                    continue;
                }

                $fact = CareerAgentProfileFact::query()->create([
                    'fact_type' => $candidate['fact_type'],
                    'fact' => $text,
                    'evidence_note' => $candidate['evidence_note'],
                    'cv_document_id' => $candidate['cv_document_id'] ?? $cvDocumentId,
                    'created_by' => $actorId,
                    'is_verified' => false,
                ]);
                $factIds[] = $fact->id;
                $existingFactSignatures[$signature] = true;
            }

            foreach ($skills as $candidate) {
                $skillName = trim($this->sanitizer->redactContactDetails($candidate['skill']));
                $signature = $this->textSignature($skillName);
                if (! $this->isUseful($skillName, 100) || isset($existingSkills[$signature])) {
                    $duplicatesSkipped++;

                    continue;
                }

                $skill = CareerAgentProfileSkill::query()->create([
                    'skill' => $skillName,
                    'evidence_note' => $candidate['evidence_note'],
                    'created_by' => $actorId,
                    'is_verified' => false,
                ]);
                $skillIds[] = $skill->id;
                $existingSkills[$signature] = true;
            }

            CareerAgentAuditEvent::query()->create([
                'event_type' => 'profile_onboarding_imported',
                'actor_user_id' => $actorId,
                'new_state' => [
                    'source' => $source,
                    'cv_document_id' => $cvDocumentId,
                    'facts_added' => count($factIds),
                    'skills_added' => count($skillIds),
                    'duplicates_skipped' => $duplicatesSkipped,
                ],
            ]);

            return [
                'facts_added' => count($factIds),
                'skills_added' => count($skillIds),
                'duplicates_skipped' => $duplicatesSkipped,
            ];
        });
    }

    private function factSignature(string $type, string $text): string
    {
        return $type.':'.$this->textSignature($text);
    }

    private function textSignature(string $text): string
    {
        $normalized = preg_replace('/[^\p{L}\p{N}]+/u', ' ', mb_strtolower(trim($text), 'UTF-8'));
        if ($normalized === null) {
            throw new \UnexpectedValueException('Could not normalize a Career Agent profile suggestion.');
        }

        return hash('sha256', trim($normalized));
    }
}
