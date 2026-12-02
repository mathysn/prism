import { fileURLToPath } from "node:url";
import tailwindcss from "@tailwindcss/vite";
import react from "@vitejs/plugin-react";
import { defineConfig, loadEnv } from "vite";

// Reads the root .env (shared with docker compose, the API and the worker).
const envDir = "../..";

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, envDir, "");
  const apiPort = env.API_PORT ?? "3000";

  return {
    envDir,
    plugins: [react(), tailwindcss()],
    // "@/…" for components added with the shadcn CLI (see components.json).
    resolve: { alias: { "@": fileURLToPath(new URL("./src", import.meta.url)) } },
    server: {
      port: Number(env.WEB_PORT ?? "5173"),
      strictPort: true,
      // Same-origin calls in development: /api/health -> http://localhost:3000/health.
      // Same origin keeps the session cookie first-party (SameSite=Lax).
      proxy: {
        "/api": {
          target: `http://localhost:${apiPort}`,
          rewrite: (path) => path.replace(/^\/api/, ""),
        },
      },
    },
  };
});
