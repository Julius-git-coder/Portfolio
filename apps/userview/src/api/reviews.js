const REVIEWS_ENDPOINT = "/api/v1/reviews";

async function requestReviews(path, options) {
  const response = await fetch(path, {
    ...options,
    headers: { Accept: "application/json", ...options?.headers },
    cache: "no-store",
  });
  const contentType = response.headers.get("content-type") || "";
  const payload = contentType.includes("application/json")
    ? await response.json()
    : { message: await response.text() };

  if (!response.ok) {
    throw new Error(payload.message || payload.error || "The reviews service is unavailable.");
  }

  return payload;
}

export function getReviews() {
  return requestReviews(REVIEWS_ENDPOINT);
}

export function submitReview(review) {
  return requestReviews(REVIEWS_ENDPOINT, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(review),
  });
}
