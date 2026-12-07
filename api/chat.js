import process from "node:process";

const GROQ_ENDPOINT = "https://api.groq.com/openai/v1/chat/completions";
const MODEL = "openai/gpt-oss-20b";
const MAX_SYSTEM_PROMPT_LENGTH = 120_000;
const MAX_MESSAGE_LENGTH = 4_000;
const MAX_HISTORY_MESSAGES = 8;

function respond(res, status, payload) {
  res.statusCode = status;
  res.setHeader("Content-Type", "application/json; charset=utf-8");
  res.setHeader("Cache-Control", "no-store");
  res.end(JSON.stringify(payload));
}

function parseBody(body) {
  if (typeof body === "string") {
    try {
      return JSON.parse(body);
    } catch {
      return null;
    }
  }
  return body;
}

function isAllowedOrigin(req) {
  const origin = req.headers.origin;
  if (!origin) return true;

  const requestHost = req.headers["x-forwarded-host"] || req.headers.host;
  try {
    return new URL(origin).host === requestHost;
  } catch {
    return false;
  }
}

export async function handleChatRequest(req, res) {
  if (req.method !== "POST") {
    res.setHeader("Allow", "POST");
    return respond(res, 405, { error: "Method not allowed." });
  }

  if (!req.headers["content-type"]?.includes("application/json")) {
    return respond(res, 415, { error: "Content-Type must be application/json." });
  }

  if (!isAllowedOrigin(req)) {
    return respond(res, 403, { error: "Cross-origin requests are not allowed." });
  }

  const body = parseBody(req.body);
  const { systemInstruction, userMessage, conversationHistory = [] } = body || {};
  if (
    typeof systemInstruction !== "string" ||
    systemInstruction.length === 0 ||
    systemInstruction.length > MAX_SYSTEM_PROMPT_LENGTH ||
    typeof userMessage !== "string" ||
    userMessage.trim().length === 0 ||
    userMessage.length > MAX_MESSAGE_LENGTH ||
    !Array.isArray(conversationHistory) ||
    conversationHistory.length > MAX_HISTORY_MESSAGES ||
    conversationHistory.some(
      (message) =>
        !message ||
        typeof message !== "object" ||
        !["user", "assistant"].includes(message.role) ||
        typeof message.content !== "string" ||
        message.content.length > MAX_MESSAGE_LENGTH
    )
  ) {
    return respond(res, 400, { error: "Invalid chat request." });
  }

  const apiKey = process.env.GROQ_API_KEY;
  if (!apiKey) {
    return respond(res, 503, { error: "The AI service is not configured." });
  }

  try {
    const completion = await fetch(GROQ_ENDPOINT, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${apiKey}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        model: MODEL,
        messages: [
          { role: "system", content: systemInstruction },
          ...conversationHistory,
          { role: "user", content: userMessage },
        ],
        temperature: 0.6,
        max_tokens: 700,
      }),
      signal: AbortSignal.timeout(30_000),
    });

    if (!completion.ok) {
      console.error(`Groq chat completion returned HTTP ${completion.status}.`);
      return respond(res, 502, { error: "The AI provider could not complete the request." });
    }

    const result = await completion.json();
    const answer = result.choices?.[0]?.message?.content;
    if (typeof answer !== "string" || answer.trim().length === 0) {
      return respond(res, 502, { error: "The AI provider returned an empty response." });
    }

    return respond(res, 200, { response: answer.trim() });
  } catch (error) {
    console.error("Groq chat completion failed:", error.message);
    return respond(res, 502, { error: "The AI service is temporarily unavailable." });
  }
}

export default handleChatRequest;
