<?php

namespace Tests\Unit;

use App\Models\CareerAgentJob;
use App\Models\CareerAgentProfileSkill;
use App\Services\CareerAgent\ExplainableJobMatchEvaluator;
use Illuminate\Database\Eloquent\Collection;
use PHPUnit\Framework\TestCase;

class ExplainableJobMatchEvaluatorTest extends TestCase
{
    public function test_match_score_is_explainable_and_uses_word_boundaries(): void
    {
        $job = new CareerAgentJob([
            'title' => 'Senior PHP engineer',
            'content_text' => 'Experience with Laravel is helpful; this role uses Golang.',
            'departments' => ['Engineering'],
            'offices' => [],
        ]);
        $skills = new Collection([
            new CareerAgentProfileSkill(['skill' => 'PHP', 'is_verified' => true]),
            new CareerAgentProfileSkill(['skill' => 'Laravel', 'is_verified' => true]),
            new CareerAgentProfileSkill(['skill' => 'Go', 'is_verified' => true]),
            new CareerAgentProfileSkill(['skill' => 'php', 'is_verified' => true]),
        ]);

        $decision = (new ExplainableJobMatchEvaluator)->evaluate($job, $skills, 65);

        $this->assertSame(67, $decision->score);
        $this->assertSame('meets_minimum_match_score', $decision->outcome);
        $this->assertSame([
            ['skill' => 'PHP', 'found_in' => ['title']],
            ['skill' => 'Laravel', 'found_in' => ['description']],
        ], $decision->matchedEvidence);
        $this->assertSame(['Go'], $decision->missingSkills);
    }

    public function test_unverified_facts_do_not_contribute_to_the_score(): void
    {
        $job = new CareerAgentJob([
            'title' => 'PHP developer',
            'content_text' => '',
            'departments' => [],
            'offices' => [],
        ]);
        $skills = new Collection([
            new CareerAgentProfileSkill(['skill' => 'PHP', 'is_verified' => false]),
        ]);

        $decision = (new ExplainableJobMatchEvaluator)->evaluate($job, $skills, 80);

        $this->assertNull($decision->score);
        $this->assertSame('profile_incomplete', $decision->outcome);
        $this->assertSame(['no_verified_skills'], $decision->reasons);
    }

    public function test_match_below_the_active_policy_threshold_is_flagged(): void
    {
        $job = new CareerAgentJob([
            'title' => 'PHP developer',
            'content_text' => '',
            'departments' => [],
            'offices' => [],
        ]);
        $skills = new Collection([
            new CareerAgentProfileSkill(['skill' => 'PHP', 'is_verified' => true]),
            new CareerAgentProfileSkill(['skill' => 'Laravel', 'is_verified' => true]),
        ]);

        $decision = (new ExplainableJobMatchEvaluator)->evaluate($job, $skills, 80);

        $this->assertSame(50, $decision->score);
        $this->assertSame('below_minimum_match_score', $decision->outcome);
        $this->assertSame(['Laravel'], $decision->missingSkills);
    }
}
