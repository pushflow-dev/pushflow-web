import js from "@eslint/js";
import { defineConfig, globalIgnores } from "eslint/config";
import globals from "globals";
import tseslint from "typescript-eslint";

export default defineConfig(
  globalIgnores(["dist/**", "coverage/**", ".yarn/**"]),
  js.configs.recommended,
  tseslint.configs.recommended,
  {
    languageOptions: { ecmaVersion: 2023, sourceType: "module" },
    rules: {
      "@typescript-eslint/consistent-type-imports": "error",
      "@typescript-eslint/no-unused-vars": ["error", { argsIgnorePattern: "^_", varsIgnorePattern: "^_" }],
    },
  },
  // The SDK runs in the browser.
  { files: ["src/**/*.ts"], languageOptions: { globals: globals.browser } },
  // The Web Push service worker: a classic script in ServiceWorkerGlobalScope.
  { files: ["public/**/*.js"], languageOptions: { globals: globals.serviceworker, sourceType: "script" } },
  // Tooling runs in Node.
  { files: ["*.config.{js,ts}"], languageOptions: { globals: globals.node } },
);
