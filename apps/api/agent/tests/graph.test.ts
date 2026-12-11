import assert from "node:assert/strict";
import { test } from "node:test";
import { generatePreparation } from "../src/graph.js";
import { preparationRequestSchema, type PreparationRequest, type PreparationResult } from "../src/contracts.js";
import { InvalidModelOutputError } from "../src/errors.js";

const request: PreparationRequest = {
  run_id: 1,
  job: {
    id: 2,
    title: "Software Engineer",
    company_name: "Example Corp",
    location: null,
    public_url: "https://jobs.example.com/2",
    description: "Build reliable software.",
  },
  verified_profile: {
    facts: [{ id: 3, type: "project", text: "Built a scheduling tool." }],
    skills: [{ id: 4, name: "TypeScript" }],
  },
};

const draft: PreparationResult = {
  job_summary: "The role builds software.",
  requirements: [{
    requirement: "Build reliable software",
    priority: "unspecified",
    evidence_quote: "Build reliable software.",
    assessment: "met",
    fact_ids: [],
    skill_ids: [4],
  }],
  fit_points: [{ analysis: "TypeScript matches a listed skill.", fact_ids: [], skill_ids: [4] }],
  draft_paragraphs: [
    { text: "My TypeScript experience is relevant.", fact_ids: [], skill_ids: [4] },
    { text: "I built a scheduling tool.", fact_ids: [3], skill_ids: [] },
  ],
  questions_for_admin: [],
};

test("runs the preparation graph with a test generator", async () => {
  const result = await generatePreparation(request, async () => draft);
  assert.deepEqual(result, draft);
});

test("accepts verified profile skill lists larger than the former 100-skill cap", () => {
  const expandedRequest = {
    ...request,
    verified_profile: {
      ...request.verified_profile,
      skills: Array.from({ length: 111 }, (_, index) => ({
        id: index + 1,
        name: `Skill ${index + 1}`,
      })),
    },
  };

  assert.equal(preparationRequestSchema.parse(expandedRequest).verified_profile.skills.length, 111);
});

test("allows a listing with no explicit requirements without inventing one", async () => {
  const noRequirements = { ...draft, requirements: [] };
  const result = await generatePreparation(request, async () => noRequirements);

  assert.deepEqual(result.requirements, []);
});

test("rejects model claims that cite unverified or unknown profile IDs", async () => {
  const invalid = {
    ...draft,
    fit_points: [{ analysis: "Unsupported.", fact_ids: [999], skill_ids: [] }],
  };

  await assert.rejects(
    generatePreparation(request, async () => invalid as PreparationResult),
    InvalidModelOutputError,
  );
});

test("rejects requirement quotes that are not present in the job listing", async () => {
  const invalid = {
    ...draft,
    requirements: [{
      ...draft.requirements[0],
      evidence_quote: "Five years of Go experience.",
    }],
  };

  await assert.rejects(
    generatePreparation(request, async () => invalid as PreparationResult),
    InvalidModelOutputError,
  );
});
