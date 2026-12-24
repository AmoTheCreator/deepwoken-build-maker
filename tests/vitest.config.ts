import path from "node:path";
import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    environment: "node",
    include: ["tests/**/*.test.ts"],
  },
  resolve: {
    alias: {
      "@deepwoken/shared/hmac": path.resolve(__dirname, "../packages/shared/src/hmac.ts"),
      "@deepwoken/shared": path.resolve(__dirname, "../packages/shared/src/index.ts"),
      "@": path.resolve(__dirname, "../apps/web/src"),
    },
  },
});
