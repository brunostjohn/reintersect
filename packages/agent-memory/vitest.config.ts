import { resolve } from "node:path";
import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    server: { deps: { inline: ["@effect/vitest"] } },
    environment: "node",
    globalSetup: resolve(__dirname, "../../packages/zero/src/__test__/dbSetup.ts"),
    hookTimeout: 120_000,
    include: ["src/**/*.test.ts"],
  },
});
