import { defineConfig } from "vitest/config";
import { fileURLToPath } from "node:url";

// `--mode` selects how the query-evaluation harness (tests/eval/) runs:
//   npm run eval         offline against the committed fixtures, printing the recall table
//   npm run eval:live    against the live catalogue (read-only), printing the table
//   npm run eval:record  live, and rewriting tests/eval/fixtures
// Plain `npm test` runs the harness offline as an ordinary suite.
export default defineConfig(({ mode }) => {
  const evalMode = mode === "live" || mode === "record" ? mode : "replay";
  const live = evalMode !== "replay";
  return {
    esbuild: { jsx: "automatic" },
    test: {
      environment: "node",
      include: ["tests/**/*.test.{ts,tsx}"],
      setupFiles: ["tests/setup.ts"],
      env: { EVAL_MODE: evalMode, ...(mode === "test" ? {} : { EVAL_REPORT: "1" }) },
      // Live runs are throttled to respect the catalogue's rate limit.
      ...(live ? { testTimeout: 120_000 } : {}),
      coverage: {
        provider: "v8",
        reporter: ["text", "html", "json-summary"],
        include: ["lib/**/*.ts", "app/api/**/*.ts"],
        exclude: ["lib/db.ts"],
      },
    },
    resolve: {
      alias: {
        "@": fileURLToPath(new URL("./", import.meta.url)),
      },
    },
  };
});
