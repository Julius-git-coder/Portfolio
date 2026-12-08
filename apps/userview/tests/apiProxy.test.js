import assert from "node:assert/strict";
import test from "node:test";
import handler from "../api/v1/index.js";

function createResponse() {
  return {
    headers: {},
    setHeader(name, value) {
      this.headers[name.toLowerCase()] = value;
    },
    end(body) {
      this.body = body;
    },
  };
}

test("API proxy fails explicitly when the Laravel origin is not configured", async () => {
  const previousOrigin = process.env.PORTFOLIO_API_ORIGIN;
  delete process.env.PORTFOLIO_API_ORIGIN;
  const response = createResponse();

  try {
    await handler({ method: "GET", url: "/api/v1/health" }, response);
    assert.equal(response.statusCode, 503);
    assert.deepEqual(JSON.parse(response.body), {
      error: "The portfolio API origin is not configured.",
    });
  } finally {
    if (previousOrigin === undefined) delete process.env.PORTFOLIO_API_ORIGIN;
    else process.env.PORTFOLIO_API_ORIGIN = previousOrigin;
  }
});

test("API proxy rejects HTTP origins instead of forwarding to an insecure backend", async () => {
  const previousOrigin = process.env.PORTFOLIO_API_ORIGIN;
  process.env.PORTFOLIO_API_ORIGIN = "http://api.example.test";
  const response = createResponse();

  try {
    await handler({ method: "GET", url: "/api/v1/health" }, response);
    assert.equal(response.statusCode, 500);
    assert.deepEqual(JSON.parse(response.body), {
      error: "The portfolio API is misconfigured.",
    });
  } finally {
    if (previousOrigin === undefined) delete process.env.PORTFOLIO_API_ORIGIN;
    else process.env.PORTFOLIO_API_ORIGIN = previousOrigin;
  }
});

test("API proxy forwards admin session cookies to the browser", async () => {
  const previousOrigin = process.env.PORTFOLIO_API_ORIGIN;
  const previousFetch = globalThis.fetch;
  process.env.PORTFOLIO_API_ORIGIN = "https://api.example.test";
  globalThis.fetch = async (_url, options) => {
    assert.equal(options.headers.get("cookie"), "portfolio_admin_session=session-value");
    const response = new Response(JSON.stringify({ user: { email: "admin@example.com" } }), {
      headers: { "content-type": "application/json" },
    });
    response.headers.append(
      "set-cookie",
      "portfolio_admin_session=session-value; Path=/; HttpOnly; SameSite=Lax",
    );
    return response;
  };
  const response = createResponse();

  try {
    await handler({
      method: "GET",
      url: "/api/v1/admin/session",
      headers: { cookie: "portfolio_admin_session=session-value" },
    }, response);
    assert.equal(response.statusCode, 200);
    assert.deepEqual(response.headers["set-cookie"], [
      "portfolio_admin_session=session-value; Path=/; HttpOnly; SameSite=Lax",
    ]);
  } finally {
    globalThis.fetch = previousFetch;
    if (previousOrigin === undefined) delete process.env.PORTFOLIO_API_ORIGIN;
    else process.env.PORTFOLIO_API_ORIGIN = previousOrigin;
  }
});

test("API proxy preserves multipart CV uploads and private download headers", async () => {
  const previousOrigin = process.env.PORTFOLIO_API_ORIGIN;
  const previousFetch = globalThis.fetch;
  const multipartBody = Buffer.from("--cv-boundary\r\nfile-bytes\x00\xff\r\n--cv-boundary--", "binary");
  const downloadBody = Buffer.from("%PDF-1.4\nprivate cv\n%%EOF");
  process.env.PORTFOLIO_API_ORIGIN = "https://api.example.test";
  globalThis.fetch = async (_url, options) => {
    assert.deepEqual(options.body, multipartBody);
    assert.equal(options.headers.get("content-type"), "multipart/form-data; boundary=cv-boundary");
    const response = new Response(downloadBody, {
      headers: {
        "cache-control": "no-store, private",
        "content-disposition": 'attachment; filename="candidate-cv.pdf"',
        "content-type": "application/pdf",
        "x-content-type-options": "nosniff",
      },
    });
    return response;
  };
  const response = createResponse();

  try {
    await handler({
      method: "POST",
      url: "/api/v1/admin/career-agent/cvs",
      headers: { "content-type": "multipart/form-data; boundary=cv-boundary" },
      body: multipartBody,
    }, response);
    assert.equal(response.statusCode, 200);
    assert.equal(response.headers["content-disposition"], 'attachment; filename="candidate-cv.pdf"');
    assert.equal(response.headers["x-content-type-options"], "nosniff");
    assert.deepEqual(response.body, downloadBody);
  } finally {
    globalThis.fetch = previousFetch;
    if (previousOrigin === undefined) delete process.env.PORTFOLIO_API_ORIGIN;
    else process.env.PORTFOLIO_API_ORIGIN = previousOrigin;
  }
});

test("API proxy rejects request bodies above its bounded upload limit", async () => {
  const previousOrigin = process.env.PORTFOLIO_API_ORIGIN;
  const previousFetch = globalThis.fetch;
  process.env.PORTFOLIO_API_ORIGIN = "https://api.example.test";
  globalThis.fetch = async () => {
    throw new Error("Oversized body must not be forwarded.");
  };
  const response = createResponse();

  try {
    await handler({
      method: "POST",
      url: "/api/v1/admin/career-agent/cvs",
      headers: { "content-type": "application/octet-stream" },
      body: Buffer.alloc(4 * 1024 * 1024 + 256 * 1024 + 1),
    }, response);
    assert.equal(response.statusCode, 413);
    assert.deepEqual(JSON.parse(response.body), { error: "Request body is too large." });
  } finally {
    globalThis.fetch = previousFetch;
    if (previousOrigin === undefined) delete process.env.PORTFOLIO_API_ORIGIN;
    else process.env.PORTFOLIO_API_ORIGIN = previousOrigin;
  }
});
