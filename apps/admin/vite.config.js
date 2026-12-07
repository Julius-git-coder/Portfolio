import { fileURLToPath } from "node:url";
import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";

const appRoot = fileURLToPath(new URL(".", import.meta.url));

export default defineConfig({
  root: appRoot,
  base: "/admin/",
  envDir: appRoot,
  plugins: [react(), tailwindcss()],
  server: {
    fs: {
      allow: [appRoot],
    },
  },
  build: {
    outDir: "dist",
    emptyOutDir: true,
  },
});
