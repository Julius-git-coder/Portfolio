import { Buffer } from "node:buffer";
import process from "node:process";

const API_PREFIX = "/api/v1";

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

  const method = req.method || "GET";
  let body;
  if (!["GET", "HEAD"].includes(method.toUpperCase()) && req.body != null) {
    body =
      typeof req.body === "string" || Buffer.isBuffer(req.body)
        ? req.body
        : JSON.stringify(req.body);
  }

  try {
    const upstream = await fetch(target, {
      method,
      headers,
      body,
      signal: AbortSignal.timeout(20_000),
    });

    res.statusCode = upstream.status;
    for (const name of ["cache-control", "content-type", "retry-after", "www-authenticate"]) {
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
