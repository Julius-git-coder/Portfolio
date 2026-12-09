import { Buffer } from "node:buffer";
import process from "node:process";
import { fileURLToPath } from "node:url";
import { defineConfig, loadEnv } from "vite";
import react from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";
import { handleChatRequest } from "./api/chat.js";

const appRoot = fileURLToPath(new URL(".", import.meta.url));

function localChatApi(mode) {
  return {
    name: "local-chat-api",
    configureServer(server) {
      const env = loadEnv(mode, appRoot, "");
      process.env.GROQ_API_KEY ||= env.GROQ_API_KEY;

      server.middlewares.use("/api/chat", (req, res) => {
        let rawBody = "";
        let bodyTooLarge = false;
        req.setEncoding("utf8");
        req.on("data", (chunk) => {
          if (bodyTooLarge) return;
          rawBody += chunk;
          if (Buffer.byteLength(rawBody) > 200_000) {
            bodyTooLarge = true;
            rawBody = "";
            res.statusCode = 413;
            res.setHeader("Content-Type", "application/json; charset=utf-8");
            res.end(JSON.stringify({ error: "Request body is too large." }));
          }
        });
        req.on("end", () => {
          if (bodyTooLarge || res.writableEnded) return;
          try {
            req.body = JSON.parse(rawBody);
          } catch {
            req.body = null;
          }
          void handleChatRequest(req, res);
        });
      });
    },
  };
}

export default defineConfig(({ mode }) => ({
  root: appRoot,
  envDir: appRoot,
  plugins: [react(), tailwindcss(), localChatApi(mode)],
  resolve: {
    alias: {
      "@": fileURLToPath(new URL("./src", import.meta.url)),
    },
  },
  server: {
    proxy: {
      "/admin": "http://127.0.0.1:5174",
      "/api/v1": "http://127.0.0.1:8000",
    },
  },
  build: {
    outDir: "dist",
    emptyOutDir: true,
  },
}));
