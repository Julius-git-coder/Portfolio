import { Buffer } from "node:buffer";
import process from "node:process";

const API_PREFIX = "/api/v1";
const MAX_REQUEST_BODY_BYTES = 4 * 1024 * 1024 + 256 * 1024;

function respond(res, status, message) {
  res.statusCode = status;
  res.setHeader("Content-Type", "application/json; charset=utf-8");
  res.setHeader("Cache-Control", "no-store");
  res.end(JSON.stringify({ error: message }));
}

function resolveApiOrigin(value) {
  let origin;
  try {
    origin = new URL(value);
  } catch {
    throw new Error("PORTFOLIO_API_ORIGIN must be an absolute HTTPS origin.");
  }

  if (
    origin.protocol !== "https:" ||
    origin.username ||
    origin.password ||
    origin.pathname !== "/" ||
    origin.search ||
    origin.hash
  ) {
    throw new Error("PORTFOLIO_API_ORIGIN must be an absolute HTTPS origin.");
  }

  return origin;
}

async function readRequestBody(req, contentType) {
  const method = (req.method || "GET").toUpperCase();
  if (["GET", "HEAD"].includes(method)) return { body: undefined };

  if (req.body != null) {
    let body;
    if (Buffer.isBuffer(req.body)) {
      body = req.body;
    } else if (typeof req.body === "string") {
      body = contentType.includes("multipart/form-data")
        ? Buffer.from(req.body, "binary")
        : req.body;
    } else if (contentType.includes("multipart/form-data")) {
      return { error: "Multipart uploads must be forwarded as raw request data.", status: 400 };
    } else {
      body = JSON.stringify(req.body);
    }

    const size = Buffer.isBuffer(body) ? body.length : Buffer.byteLength(body);
    return size > MAX_REQUEST_BODY_BYTES
      ? { error: "Request body is too large.", status: 413 }
      : { body };
  }

  if (typeof req[Symbol.asyncIterator] !== "function") return { body: undefined };

  const chunks = [];
  let size = 0;
  for await (const chunk of req) {
    const buffer = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
    size += buffer.length;
    if (size > MAX_REQUEST_BODY_BYTES) {
      return { error: "Request body is too large.", status: 413 };
    }
    chunks.push(buffer);
  }

  return { body: chunks.length > 0 ? Buffer.concat(chunks, size) : undefined };
}

export default async function handler(req, res) {
  const configuredOrigin = process.env.PORTFOLIO_API_ORIGIN;
  if (!configuredOrigin) {
    return respond(res, 503, "The portfolio API origin is not configured.");
  }

  let origin;
  try {
    origin = resolveApiOrigin(configuredOrigin);
  } catch (error) {
    console.error(error.message);
    return respond(res, 500, "The portfolio API is misconfigured.");
  }

  const incomingUrl = new URL(req.url, "https://portfolio.local");
  if (!incomingUrl.pathname.startsWith(`${API_PREFIX}/`)) {
    return respond(res, 404, "API route not found.");
  }

  const target = new URL(
    `${API_PREFIX}${incomingUrl.pathname.slice(API_PREFIX.length)}${incomingUrl.search}`,
    origin,
  );
  const headers = new Headers(req.headers);
  headers.delete("connection");
  headers.delete("content-length");
  headers.delete("host");
  headers.delete("x-forwarded-host");
  headers.delete("transfer-encoding");

  const method = req.method || "GET";
  const requestBody = await readRequestBody(req, req.headers?.["content-type"] || "");
  if (requestBody.error) {
    return respond(res, requestBody.status, requestBody.error);
  }

  try {
    const upstream = await fetch(target, {
      method,
      headers,
      body: requestBody.body,
      signal: AbortSignal.timeout(20_000),
    });

    res.statusCode = upstream.status;
    for (const name of [
      "cache-control",
      "content-disposition",
      "content-type",
      "retry-after",
      "www-authenticate",
      "x-content-type-options",
    ]) {
      const value = upstream.headers.get(name);
      if (value) res.setHeader(name, value);
    }
    const cookies = upstream.headers.getSetCookie();
    if (cookies.length > 0) res.setHeader("Set-Cookie", cookies);
    res.end(Buffer.from(await upstream.arrayBuffer()));
  } catch (error) {
    console.error("Portfolio API proxy request failed:", error.message);
    respond(res, 502, "The portfolio API is temporarily unavailable.");
  }
}
