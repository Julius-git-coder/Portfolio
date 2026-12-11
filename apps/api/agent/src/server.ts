import { timingSafeEqual } from "node:crypto";
import { createServer, type IncomingMessage, type ServerResponse } from "node:http";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { config as loadDotenv } from "dotenv";
import { InvalidModelOutputError, ModelNotConfiguredError, ModelUnavailableError } from "./errors.js";
import { generatePreparation } from "./graph.js";
import { preparationRequestSchema } from "./contracts.js";

loadDotenv({ path: fileURLToPath(new URL("../.env", import.meta.url)), quiet: true });

const MAX_BODY_BYTES = 512 * 1024;
const MIN_TOKEN_LENGTH = 32;

type WorkerDependencies = {
  token: string | undefined;
  model: string;
  prepare: (input: unknown) => Promise<unknown>;
};

function respond(res: ServerResponse, status: number, payload: unknown): void {
  res.statusCode = status;
  res.setHeader("Content-Type", "application/json; charset=utf-8");
  res.setHeader("Cache-Control", "no-store");
  res.end(JSON.stringify(payload));
}

function isAuthorized(req: IncomingMessage, token: string | undefined): boolean {
  const supplied = req.headers.authorization;
  if (typeof supplied !== "string" || !token || token.length < MIN_TOKEN_LENGTH) {
    return false;
  }

  const expected = Buffer.from(`Bearer ${token}`);
  const actual = Buffer.from(supplied);
  return expected.length === actual.length && timingSafeEqual(expected, actual);
}

async function readJson(req: IncomingMessage): Promise<unknown> {
  const chunks: Buffer[] = [];
  let size = 0;
  for await (const chunk of req) {
    const data = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
    size += data.length;
    if (size > MAX_BODY_BYTES) {
      throw new RangeError("request_body_too_large");
    }
    chunks.push(data);
  }

  try {
    return JSON.parse(Buffer.concat(chunks).toString("utf8")) as unknown;
  } catch {
    throw new SyntaxError("invalid_json");
  }
}

async function handleRequest(
  req: IncomingMessage,
  res: ServerResponse,
  dependencies: WorkerDependencies,
): Promise<void> {
  const path = new URL(req.url || "/", "http://worker.local").pathname;
  if (req.method === "GET" && path === "/health") {
    const ready = Boolean(
      dependencies.token
      && dependencies.token.length >= MIN_TOKEN_LENGTH
      && process.env.CAREER_AGENT_GROQ_API_KEY,
    );
    return respond(res, ready ? 200 : 503, {
      status: ready ? "ok" : "not_configured",
      service: "career-agent-worker",
    });
  }

  if (req.method !== "POST" || path !== "/prepare") {
    res.setHeader("Allow", "GET, POST");
    return respond(res, 404, { error: "route_not_found" });
  }
  if (!dependencies.token || dependencies.token.length < MIN_TOKEN_LENGTH) {
    return respond(res, 503, { error: "worker_not_configured" });
  }
  if (!isAuthorized(req, dependencies.token)) {
    return respond(res, 401, { error: "unauthorized" });
  }
  if (!req.headers["content-type"]?.includes("application/json")) {
    return respond(res, 415, { error: "json_required" });
  }

  let body: unknown;
  try {
    body = await readJson(req);
  } catch (error) {
    if (error instanceof RangeError) {
      return respond(res, 413, { error: "request_too_large" });
    }
    return respond(res, 400, { error: "invalid_json" });
  }

  const request = preparationRequestSchema.safeParse(body);
  if (!request.success) {
    return respond(res, 422, { error: "invalid_request" });
  }

  try {
    const result = await dependencies.prepare(request.data);
    return respond(res, 200, { model: dependencies.model, result });
  } catch (error) {
    if (error instanceof ModelNotConfiguredError) {
      return respond(res, 503, { error: "model_not_configured" });
    }
    if (error instanceof ModelUnavailableError) {
      const errorCode = error.providerCode === "rate_limit_exceeded" || error.providerStatus === 429
        ? "model_rate_limited"
        : error.providerCode === "json_validate_failed"
          ? "model_schema_validation_failed"
          : error.providerStatus === 401 || error.providerStatus === 403
            ? "model_auth_failed"
            : error.providerStatus === 400 || error.providerStatus === 413
              ? "model_request_rejected"
              : "model_unavailable";
      console.warn("Career-agent model provider request failed.", {
        status: error.providerStatus ?? null,
        code: error.providerCode ?? null,
      });
      return respond(res, 502, { error: errorCode });
    }
    if (error instanceof InvalidModelOutputError) {
      return respond(res, 502, { error: "invalid_model_output" });
    }

    console.error("Career-agent worker request failed.");
    return respond(res, 500, { error: "worker_failed" });
  }
}

export function createWorkerServer(dependencies: WorkerDependencies) {
  return createServer((req, res) => {
    void handleRequest(req, res, dependencies).catch(() => {
      if (!res.headersSent) {
        respond(res, 500, { error: "worker_failed" });
      } else {
        res.destroy();
      }
    });
  });
}

if (process.argv[1] && fileURLToPath(import.meta.url) === resolve(process.argv[1])) {
  const port = Number(process.env.CAREER_AGENT_WORKER_PORT || 8100);
  const host = process.env.CAREER_AGENT_WORKER_HOST || "127.0.0.1";
  const model = process.env.CAREER_AGENT_GROQ_MODEL || "openai/gpt-oss-20b";
  const server = createWorkerServer({
    token: process.env.CAREER_AGENT_WORKER_TOKEN,
    model,
    prepare: generatePreparation,
  });
  server.listen(port, host, () => {
    console.log(`Career-agent worker listening on ${host}:${port}.`);
  });
}
