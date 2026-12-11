import { z } from "zod";

const sourceFactSchema = z.object({
  id: z.number().int().positive(),
  type: z.enum(["employment", "education", "certification", "project", "achievement"]),
  text: z.string().min(1).max(2000),
}).strict();

const sourceSkillSchema = z.object({
  id: z.number().int().positive(),
  name: z.string().min(1).max(100),
}).strict();

export const preparationRequestSchema = z.object({
  run_id: z.number().int().positive(),
  job: z.object({
    id: z.number().int().positive(),
    title: z.string().min(1).max(500),
    company_name: z.string().min(1).max(160),
    location: z.string().max(300).nullable(),
    public_url: z.string().url().max(2048),
    description: z.string().min(1).max(40_000),
  }).strict(),
  verified_profile: z.object({
    facts: z.array(sourceFactSchema).max(100),
    skills: z.array(sourceSkillSchema).max(200),
  }).strict(),
}).strict().refine(
  (request) => request.verified_profile.facts.length > 0 || request.verified_profile.skills.length > 0,
  { message: "At least one verified fact or skill is required." },
);

const evidenceSchema = z.object({
  fact_ids: z.array(z.number().int().positive()).max(100),
  skill_ids: z.array(z.number().int().positive()).max(100),
}).strict().refine((evidence) => evidence.fact_ids.length > 0 || evidence.skill_ids.length > 0, {
  message: "Every generated point must cite verified profile evidence.",
});

const requirementSchema = z.object({
  requirement: z.string().min(1).max(500),
  priority: z.enum(["required", "preferred", "unspecified"]),
  evidence_quote: z.string().min(1).max(800).refine((quote) => quote.trim().length > 0),
  assessment: z.enum(["met", "partial", "not_proven"]),
  fact_ids: z.array(z.number().int().positive()).max(100),
  skill_ids: z.array(z.number().int().positive()).max(200),
}).strict().refine(
  (requirement) => requirement.assessment === "not_proven"
    ? requirement.fact_ids.length === 0 && requirement.skill_ids.length === 0
    : requirement.fact_ids.length > 0 || requirement.skill_ids.length > 0,
  { message: "Requirement assessments must cite appropriate verified profile evidence." },
);

export const preparationResultSchema = z.object({
  job_summary: z.string().min(1).max(1200),
  requirements: z.array(requirementSchema).max(20),
  fit_points: z.array(z.object({
    analysis: z.string().min(1).max(1000),
    ...evidenceSchema.shape,
  }).strict().refine(
    (point) => point.fact_ids.length > 0 || point.skill_ids.length > 0,
    { message: "Every fit point must cite verified profile evidence." },
  )).min(1).max(8),
  draft_paragraphs: z.array(z.object({
    text: z.string().min(1).max(1800),
    ...evidenceSchema.shape,
  }).strict().refine(
    (paragraph) => paragraph.fact_ids.length > 0 || paragraph.skill_ids.length > 0,
    { message: "Every draft paragraph must cite verified profile evidence." },
  )).min(2).max(6),
  questions_for_admin: z.array(z.string().min(1).max(500)).max(8),
}).strict();

export const preparationResultJsonSchema = {
  type: "object",
  properties: {
    job_summary: { type: "string" },
    requirements: {
      type: "array",
      items: {
        type: "object",
        properties: {
          requirement: { type: "string" },
          priority: { type: "string", enum: ["required", "preferred", "unspecified"] },
          evidence_quote: { type: "string" },
          assessment: { type: "string", enum: ["met", "partial", "not_proven"] },
          fact_ids: { type: "array", items: { type: "integer" } },
          skill_ids: { type: "array", items: { type: "integer" } },
        },
        required: ["requirement", "priority", "evidence_quote", "assessment", "fact_ids", "skill_ids"],
        additionalProperties: false,
      },
    },
    fit_points: {
      type: "array",
      items: {
        type: "object",
        properties: {
          analysis: { type: "string" },
          fact_ids: { type: "array", items: { type: "integer" } },
          skill_ids: { type: "array", items: { type: "integer" } },
        },
        required: ["analysis", "fact_ids", "skill_ids"],
        additionalProperties: false,
      },
    },
    draft_paragraphs: {
      type: "array",
      items: {
        type: "object",
        properties: {
          text: { type: "string" },
          fact_ids: { type: "array", items: { type: "integer" } },
          skill_ids: { type: "array", items: { type: "integer" } },
        },
        required: ["text", "fact_ids", "skill_ids"],
        additionalProperties: false,
      },
    },
    questions_for_admin: { type: "array", items: { type: "string" } },
  },
  required: ["job_summary", "requirements", "fit_points", "draft_paragraphs", "questions_for_admin"],
  additionalProperties: false,
} as const;

export type PreparationRequest = z.infer<typeof preparationRequestSchema>;
export type PreparationResult = z.infer<typeof preparationResultSchema>;

export function validateEvidenceReferences(
  result: PreparationResult,
  request: PreparationRequest,
): boolean {
  const allowedFactIds = new Set(request.verified_profile.facts.map(({ id }) => id));
  const allowedSkillIds = new Set(request.verified_profile.skills.map(({ id }) => id));
  const points = [...result.fit_points, ...result.draft_paragraphs];
  const normalize = (value: string) => value.normalize("NFKC").replace(/\s+/gu, " ").trim().toLowerCase();
  const description = normalize(request.job.description);

  return points.every((point) => (
    point.fact_ids.every((id) => allowedFactIds.has(id))
    && point.skill_ids.every((id) => allowedSkillIds.has(id))
  )) && result.requirements.every((requirement) => (
    requirement.fact_ids.every((id) => allowedFactIds.has(id))
    && requirement.skill_ids.every((id) => allowedSkillIds.has(id))
    && normalize(requirement.evidence_quote).length > 0
    && description.includes(normalize(requirement.evidence_quote))
  ));
}
