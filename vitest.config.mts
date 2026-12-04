import { globSync, readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { defineConfig } from "vitest/config";
import react from "@vitejs/plugin-react";

/**
 * Client UI ("use client" components) is left out of coverage (decision 1a): E2E covers it in a
 * real browser, and jsdom numbers for it would be noise. A leading comment may come first.
 */
function isClientModule(source: string): boolean {
  // Skips leading comments with plain string scanning (a regular expression for this backtracks
  // badly on unusual input), then looks for the directive.
  let rest = source.trimStart();
  for (;;) {
    if (rest.startsWith("//")) {
      const end = rest.indexOf("\n");
      rest = end < 0 ? "" : rest.slice(end + 1).trimStart();
    } else if (rest.startsWith("/*")) {
      const end = rest.indexOf("*/");
      if (end < 0) return false;
      rest = rest.slice(end + 2).trimStart();
    } else {
      return rest.startsWith('"use client"') || rest.startsWith("'use client'");
    }
  }
}
const clientComponents = globSync("components/**/*.{ts,tsx}").filter((file) =>
  isClientModule(readFileSync(file, "utf8")),
);

export default defineConfig({
  plugins: [react()],
  resolve: {
    tsconfigPaths: true,
    alias: {
      "server-only": fileURLToPath(new URL("./tests/setup/server-only-stub.ts", import.meta.url)),
    },
  },
  test: {
    // next-intl's ESM build imports "next/server" without an extension, which Node's resolver
    // rejects; processing it through Vite resolves it like Next.js does (proxy.test.ts).
    server: { deps: { inline: ["next-intl"] } },
    projects: [
      {
        extends: true,
        test: {
          name: "unit",
          environment: "jsdom",
          include: ["**/*.test.{ts,tsx}"],
          exclude: [
            "node_modules/**",
            ".next/**",
            "e2e/**",
            "**/*.int.test.ts",
            "**/*.supabase.test.ts",
          ],
          setupFiles: ["./tests/setup/unit.ts"],
          restoreMocks: true,
        },
      },
      {
        extends: true,
        test: {
          name: "integration",
          environment: "node",
          include: ["**/*.int.test.ts"],
          exclude: ["node_modules/**", ".next/**"],
          setupFiles: ["./tests/setup/integration.ts"],
          globalSetup: ["./tests/setup/integration-global.ts"],
          // Integration tests share one database; run files sequentially.
          fileParallelism: false,
          testTimeout: 30_000,
          hookTimeout: 60_000,
        },
      },
      {
        extends: true,
        test: {
          name: "supabase",
          environment: "node",
          include: ["tests/supabase/**/*.supabase.test.ts"],
          globalSetup: ["./tests/supabase/global-setup.ts"],
          fileParallelism: false,
          testTimeout: 30_000,
          hookTimeout: 120_000,
        },
      },
    ],
    coverage: {
      // Unit and integration tests together (`npm run test:coverage`). Scope (phase 9, decision
      // 1a, docs/testing.md): lib, server components, server actions and route handlers. Pages,
      // layouts and client UI are covered by E2E instead.
      provider: "v8",
      reporter: ["text-summary", "html", "json-summary", "lcov"],
      include: [
        "lib/**/*.{ts,tsx}",
        "components/**/*.{ts,tsx}",
        "app/actions/**/*.ts",
        "app/**/route.ts",
      ],
      exclude: [
        "**/*.test.{ts,tsx}",
        "**/*.d.ts",
        "lib/generated/**",
        "components/ui/**",
        ...clientComponents,
      ],
      // Targets (decision 1a): lib >= 85 % and everything in scope >= 70 % of lines. The floors
      // below are a ratchet above those targets: CI fails when coverage drops under them, and
      // local runs (not CI) raise them when coverage improves; commit the updated values.
      thresholds: {
        autoUpdate: process.env.CI
          ? false
          : (newThreshold: number) => Math.floor(newThreshold * 100) / 100,
        lines: 92.34,
        statements: 90.67,
        functions: 90.36,
        branches: 82.53,
        "lib/**": { lines: 93.44, statements: 91.87, functions: 92.24, branches: 83.39 },
      },
    },
  },
});
