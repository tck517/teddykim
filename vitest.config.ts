import path from "path";
import react from "@vitejs/plugin-react";
import { defineConfig } from "vitest/config";

export default defineConfig({
  plugins: [react()],
  resolve: {
    alias: {
      "@": path.resolve(__dirname, "."),
    },
  },
  test: {
    environment: "jsdom",
    setupFiles: ["./vitest.setup.ts"],
    // Bound worker forks and timeout so spawnSync shell-script tests in
    // scripts/__tests__/ do not starve Vitest IPC or trip the 5s default.
    testTimeout: 30000,
    poolOptions: {
      forks: {
        maxForks: 4,
      },
    },
  },
});
