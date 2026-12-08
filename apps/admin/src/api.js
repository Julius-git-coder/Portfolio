const API_BASE = "/api/v1";
let csrfToken = "";

export class ApiError extends Error {
  constructor(message, status) {
    super(message);
    this.name = "ApiError";
    this.status = status;
  }
}

export async function refreshCsrfToken() {
  const response = await fetch(`${API_BASE}/csrf-token`, {
    credentials: "same-origin",
    headers: { Accept: "application/json" },
    cache: "no-store",
  });
  const payload = await readResponse(response);
  csrfToken = payload.csrfToken;
  return csrfToken;
}

export async function adminApi(path, { method = "GET", body } = {}) {
  const upperMethod = method.toUpperCase();
  const isMutation = !["GET", "HEAD", "OPTIONS"].includes(upperMethod);
  const isFormData = typeof FormData !== "undefined" && body instanceof FormData;
  if (isMutation && !csrfToken) {
    await refreshCsrfToken();
  }

  const headers = { Accept: "application/json" };
  if (body !== undefined && !isFormData) headers["Content-Type"] = "application/json";
  if (isMutation) headers["X-CSRF-TOKEN"] = csrfToken;

  const response = await fetch(`${API_BASE}${path}`, {
    method: upperMethod,
    credentials: "same-origin",
    headers,
    cache: "no-store",
    ...(body !== undefined ? { body: isFormData ? body : JSON.stringify(body) } : {}),
  });

  return readResponse(response);
}

async function readResponse(response) {
  const contentType = response.headers.get("content-type") || "";
  const payload = contentType.includes("application/json")
    ? await response.json()
    : { message: await response.text() };

  if (!response.ok) {
    if (response.status === 428 && payload.code) {
      window.dispatchEvent(new CustomEvent("admin:mfa-required", { detail: payload.code }));
    }

    throw new ApiError(
      payload.message || payload.error || "The request could not be completed.",
      response.status,
    );
  }

  return payload;
}
