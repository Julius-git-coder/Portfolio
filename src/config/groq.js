export async function generateGroqResponse(systemInstruction, userMessage, conversationHistory = []) {
  const response = await fetch("/api/chat", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      systemInstruction,
      userMessage,
      conversationHistory,
    }),
  });

  if (!response.ok) {
    const error = await response.json().catch(() => null);
    throw new Error(error?.error || `AI service request failed (${response.status}).`);
  }

  const result = await response.json();
  return result.response;
}
