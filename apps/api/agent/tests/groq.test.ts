import assert from "node:assert/strict";
import { test } from "node:test";
import {
  preparationResultJsonSchema,
  type PreparationRequest,
  type PreparationResult,
} from "../src/contracts.js";
import { ModelUnavailableError } from "../src/errors.js";
import { generateWithGroq } from "../src/groq.js";

const request: PreparationRequest = {
  run_id: 1,
  job: {
    id: 2,
    title: "Software Engineer",
    company_name: "Example Corp",
    location: "Remote",
    public_url: "https://jobs.example.com/2",
    description: "Build reliable software using TypeScript.",
  },
  verified_profile: {
    facts: [{ id: 3, type: "project", text: "Built a scheduling tool." }],
    skills: [{ id: 4, name: "TypeScript" }],
  },
};

const result: PreparationResult = {
  job_summary: "The role builds software.",
  requirements: [{
    requirement: "Build reliable software with TypeScript",
    priority: "required",
    evidence_quote: "Build reliable software using TypeScript.",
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

test("requests a strict Groq JSON schema response", async (t) => {
  const previousApiKey = process.env.CAREER_AGENT_GROQ_API_KEY;
  const previousModel = process.env.CAREER_AGENT_GROQ_MODEL;
  process.env.CAREER_AGENT_GROQ_API_KEY = "test-groq-key";
  process.env.CAREER_AGENT_GROQ_MODEL = "test-model";

  let serializedBody: string | null = null;
  t.mock.method(globalThis, "fetch", async (_input, init) => {
    serializedBody = String(init?.body);
    return new Response(JSON.stringify({
      choices: [{ message: { content: JSON.stringify(result) } }],
    }), {
      status: 200,
      headers: { "Content-Type": "application/json" },
    });
  });

  try {
    assert.deepEqual(await generateWithGroq(request), result);
    assert.ok(serializedBody);
    const body = JSON.parse(serializedBody) as { max_tokens: number; response_format: unknown };
    assert.equal(body.max_tokens, 2500);
    assert.deepEqual(body.response_format, {
      type: "json_schema",
      json_schema: {
        name: "career_agent_preparation",
        strict: true,
        schema: preparationResultJsonSchema,
      },
    });
  } finally {
    if (previousApiKey === undefined) {
      delete process.env.CAREER_AGENT_GROQ_API_KEY;
    } else {
      process.env.CAREER_AGENT_GROQ_API_KEY = previousApiKey;
    }

    if (previousModel === undefined) {
      delete process.env.CAREER_AGENT_GROQ_MODEL;
    } else {
      process.env.CAREER_AGENT_GROQ_MODEL = previousModel;
    }
  }
});

test("retries schema-validation failures once in JSON object mode", async (t) => {
  const previousApiKey = process.env.CAREER_AGENT_GROQ_API_KEY;
  const previousModel = process.env.CAREER_AGENT_GROQ_MODEL;
  process.env.CAREER_AGENT_GROQ_API_KEY = "test-groq-key";
  process.env.CAREER_AGENT_GROQ_MODEL = "test-model";

  const responseFormats: unknown[] = [];
  t.mock.method(globalThis, "fetch", async (_input, init) => {
    const body = JSON.parse(String(init?.body)) as { response_format: unknown };
    responseFormats.push(body.response_format);
    if (responseFormats.length === 1) {
      return new Response(JSON.stringify({ error: { code: "json_validate_failed" } }), {
        status: 400,
        headers: { "Content-Type": "application/json" },
      });
    }

    return new Response(JSON.stringify({
      choices: [{ message: { content: JSON.stringify(result) } }],
    }), {
      status: 200,
      headers: { "Content-Type": "application/json" },
    });
  });

  try {
    assert.deepEqual(await generateWithGroq(request), result);
    assert.equal(responseFormats.length, 2);
    assert.deepEqual(responseFormats[0], {
      type: "json_schema",
      json_schema: {
        name: "career_agent_preparation",
        strict: true,
        schema: preparationResultJsonSchema,
      },
    });
    assert.deepEqual(responseFormats[1], { type: "json_object" });
  } finally {
    if (previousApiKey === undefined) {
      delete process.env.CAREER_AGENT_GROQ_API_KEY;
    } else {
      process.env.CAREER_AGENT_GROQ_API_KEY = previousApiKey;
    }
    if (previousModel === undefined) {
      delete process.env.CAREER_AGENT_GROQ_MODEL;
    } else {
      process.env.CAREER_AGENT_GROQ_MODEL = previousModel;
    }
  }
});

test("classifies rate-limit responses without retaining provider response text", async (t) => {
  const previousApiKey = process.env.CAREER_AGENT_GROQ_API_KEY;
  process.env.CAREER_AGENT_GROQ_API_KEY = "test-groq-key";
  t.mock.method(globalThis, "fetch", async () => new Response(JSON.stringify({
    error: {
      code: "rate_limit_exceeded",
      message: "Sensitive provider response text must not be retained.",
    },
  }), {
    status: 429,
    headers: { "Content-Type": "application/json" },
  }));

  try {
    await assert.rejects(generateWithGroq(request), (error: unknown) => {
      assert.ok(error instanceof ModelUnavailableError);
      assert.equal(error.providerStatus, 429);
      assert.equal(error.providerCode, "rate_limit_exceeded");
      assert.equal(error.message, "The configured model provider returned an error.");
      return true;
    });
  } finally {
    if (previousApiKey === undefined) {
      delete process.env.CAREER_AGENT_GROQ_API_KEY;
    } else {
      process.env.CAREER_AGENT_GROQ_API_KEY = previousApiKey;
    }
  }
});
