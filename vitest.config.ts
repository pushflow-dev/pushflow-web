import { defineConfig } from "vitest/config";

// The SDK runs against a small fake browser (test/browser.ts): no DOM library needed.
export default defineConfig({
  test: { include: ["test/**/*.test.ts"] },
});
