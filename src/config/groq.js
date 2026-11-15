import Groq from "groq-sdk";

// ============================================================
// Groq AI Configuration
// ============================================================
// Get your FREE API key: https://console.groq.com/keys
// 1. Go to the link above
// 2. Click "Create API Key"
// 3. Paste it in your .env file as VITE_GROQ_API_KEY
// ============================================================

const GROQ_API_KEY = import.meta.env.VITE_GROQ_API_KEY;

let groq = null;

// Create a Groq chat completion with system instruction
// Groq uses OpenAI-compatible API format with messages array
export async function generateGroqResponse(systemInstruction, userMessage) {
  if (!GROQ_API_KEY) return null;
  
  if (!groq) {
    groq = new Groq({ apiKey: GROQ_API_KEY });
  }

  try {
    const completion = await groq.chat.completions.create({
      messages: [
        { role: "system", content: systemInstruction },
        { role: "user", content: userMessage },
      ],
      model: "openai/gpt-oss-20b",
      temperature: 0.7,
      max_tokens: 500,
    });

    const response = completion.choices?.[0]?.message?.content;
    return response || null;
  } catch (error) {
    console.error("Groq API error:", error.message);
    return null;
  }
}

export { GROQ_API_KEY };
