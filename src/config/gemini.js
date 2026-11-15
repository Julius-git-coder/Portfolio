import { GoogleGenerativeAI } from "@google/generative-ai";

// ============================================================
// Google Gemini AI Configuration
// ============================================================
// Get your FREE API key: https://aistudio.google.com/app/apikey
// 1. Go to the link above
// 2. Click "Create API Key"
// 3. Paste it below
// ============================================================

const GEMINI_API_KEY = import.meta.env.VITE_GEMINI_API_KEY; // Gemini API Key for portfolio chatbot

let genAI = null;
let cachedModel = null;
let cachedSystemInstruction = null;

// Create model with optional system instruction
// systemInstruction must be passed here, NOT in generateContent()
// Caches the model so it's not recreated on every request
export function createModel(systemInstruction) {
  if (!GEMINI_API_KEY) return null;
  if (!genAI) genAI = new GoogleGenerativeAI(GEMINI_API_KEY);

  // Cache the model — system instruction doesn't change between requests
  if (cachedModel && cachedSystemInstruction === systemInstruction) {
    return cachedModel;
  }

  const config = {
    model: "gemini-2.0-flash",
    generationConfig: {
      temperature: 0.7,
      maxOutputTokens: 500,
    },
  };

  if (systemInstruction) {
    config.systemInstruction = systemInstruction;
  }

  cachedModel = genAI.getGenerativeModel(config);
  cachedSystemInstruction = systemInstruction;
  return cachedModel;
}

// Default model without system instruction (for backward compatibility)
let model = null;
if (GEMINI_API_KEY) {
  genAI = new GoogleGenerativeAI(GEMINI_API_KEY);
  model = genAI.getGenerativeModel({
    model: "gemini-2.0-flash",
    generationConfig: {
      temperature: 0.7,
      maxOutputTokens: 500,
    },
  });
}

export { model, GEMINI_API_KEY };
