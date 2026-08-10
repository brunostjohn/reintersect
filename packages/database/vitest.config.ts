import { defineConfig } from "vitest/config";

const isCI = !!process.env.GITHUB_ACTIONS;

export default defineConfig({
  test: {
    watch: false,
    include: ["src/**/*.{test,spec}.ts", "seed/**/*.{test,spec}.ts"],
    exclude: ["node_modules", "dist", "build", ".turbo", "generatedClient", "generatedZero"],
    environment: "node",
    reporters: isCI ? ["default", "junit"] : ["default"],
    outputFile: isCI ? { junit: "../../test-results/database.xml" } : undefined,
  },
});
