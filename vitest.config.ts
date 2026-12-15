import { defineConfig } from "vitest/config";

export default defineConfig({
  test: { environment: "happy-dom", globals: true, include: ["test/**/*.test.ts"] },
  define: { __TESSERA_VERSION__: JSON.stringify("test") },
});
