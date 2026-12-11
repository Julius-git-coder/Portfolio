import assert from "node:assert/strict";
import { once } from "node:events";
import { after, before, test } from "node:test";
import type { AddressInfo } from "node:net";
import { createWorkerServer } from "../src/server.js";
import type { PreparationRequest, PreparationResult } from "../src/contracts.js";
import { ModelUnavailableError } from "../src/errors.js";

const token = "local-test-token-123456789012345678901234";
const requestBody: PreparationRequest = {
  run_id: 1,
  job: {
    id: 2,
    title: "Software Engineer",
    company_name: "Example Corp",
    location: "Remote",
    public_url: "https://jobs.example.com/2",
    description: "Build and maintain reliable software.",
  },
  verified_profile: {
    facts: [{ id: 3, type: "project", text: "Built a synthetic scheduling tool." }],
    skills: [{ id: 4, name: "TypeScript" }],
  },
};
const result: PreparationResult = {
  job_summary: "The role focuses on software delivery.",
  requirements: [{
    requirement: "Maintain reliable software",
    priority: "unspecified",
    evidence_quote: "Build and maintain reliable software.",
    assessment: "met",
    fact_ids: [3],
    skill_ids: [],
  }],
  fit_points: [{ analysis: "The verified skill aligns with the listing.", fact_ids: [], skill_ids: [4] }],
  draft_paragraphs: [
    { text: "My TypeScript experience is relevant.", fact_ids: [], skill_ids: [4] },
    { text: "I also built a scheduling tool.", fact_ids: [3], skill_ids: [] },
  ],
  questions_for_admin: [],
};

let server: ReturnType<typeof createWorkerServer>;
let baseUrl: string;
let prepareCalls = 0;
let prepareError: Error | null = null;

before(async () => {
  server = createWorkerServer({
    token,
    model: "test-model",
    prepare: async () => {
      prepareCalls++;
      if (prepareError) throw prepareError;
      return result;
    },
  });
  server.listen(0, "127.0.0.1");
  await once(server, "listening");
  const address = server.address() as AddressInfo;
  baseUrl = `http://127.0.0.1:${address.port}`;
});

after(async () => {
  server.close();
  await once(server, "close");
});

test("requires the internal worker token", async () => {
  const response = await fetch(`${baseUrl}/prepare`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(requestBody),
  });

  assert.equal(response.status, 401);
  assert.equal(prepareCalls, 0);
});

test("rejects CV fields rather than sending them to the model", async () => {
  const response = await fetch(`${baseUrl}/prepare`, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${token}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({ ...requestBody, cv_text: "private CV content" }),
  });

  assert.equal(response.status, 422);
  assert.equal(prepareCalls, 0);
});

test("returns only a validated, evidence-referenced preparation", async () => {
  const response = await fetch(`${baseUrl}/prepare`, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${token}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify(requestBody),
  });
  const payload = await response.json();

  assert.equal(response.status, 200);
  assert.equal(payload.model, "test-model");
  assert.deepEqual(payload.result, result);
  assert.equal(prepareCalls, 1);
});

test("returns a distinct safe error for provider rate limits", async () => {
  prepareError = new ModelUnavailableError("provider error", 413, "rate_limit_exceeded");

  try {
    const response = await fetch(`${baseUrl}/prepare`, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${token}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify(requestBody),
    });
    const payload = await response.json();

    assert.equal(response.status, 502);
    assert.deepEqual(payload, { error: "model_rate_limited" });
  } finally {
    prepareError = null;
  }
});

test("reports a structured-output validation failure after the fallback is rejected", async () => {
  prepareError = new ModelUnavailableError("provider error", 400, "json_validate_failed");

  try {
    const response = await fetch(`${baseUrl}/prepare`, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${token}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify(requestBody),
    });
    const payload = await response.json();

    assert.equal(response.status, 502);
    assert.deepEqual(payload, { error: "model_schema_validation_failed" });
  } finally {
    prepareError = null;
  }
});
