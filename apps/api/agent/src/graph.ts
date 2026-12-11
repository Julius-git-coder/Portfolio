import { Annotation, END, START, StateGraph } from "@langchain/langgraph";
import {
  preparationRequestSchema,
  preparationResultSchema,
  validateEvidenceReferences,
  type PreparationRequest,
  type PreparationResult,
} from "./contracts.js";
import { InvalidModelOutputError } from "./errors.js";
import { generateWithGroq } from "./groq.js";

export type PreparationGenerator = (request: PreparationRequest) => Promise<PreparationResult>;

const AgentState = Annotation.Root({
  request: Annotation<PreparationRequest>(),
  result: Annotation<PreparationResult>(),
});

export function createPreparationGraph(generate: PreparationGenerator) {
  return new StateGraph(AgentState)
    .addNode("generate_reviewable_prep", async ({ request }) => ({
      result: await generate(request),
    }))
    .addEdge(START, "generate_reviewable_prep")
    .addEdge("generate_reviewable_prep", END)
    .compile();
}

export async function generatePreparation(
  input: unknown,
  generate: PreparationGenerator = generateWithGroq,
): Promise<PreparationResult> {
  const request = preparationRequestSchema.parse(input);
  const graph = createPreparationGraph(generate);
  const state = await graph.invoke({ request });
  const result = preparationResultSchema.safeParse(state.result);
  if (!result.success || !validateEvidenceReferences(result.data, request)) {
    throw new InvalidModelOutputError("Model output did not cite only verified profile evidence.");
  }

  return result.data;
}
