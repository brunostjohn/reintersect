import { defineConfig } from "checkly";
import { Frequency } from "checkly/constructs";

export default defineConfig({
  projectName: "Reintersect",
  logicalId: "reintersect",
  repoUrl: "https://github.com/reintersect/reintersect",
  checks: {
    activated: true,
    playwrightConfigPath: "./playwright.config.ts",
    muted: false,
    runtimeId: "2025.04",
    frequency: Frequency.EVERY_5M,
    locations: ["us-east-1", "eu-central-1"],
    tags: ["website", "api"],
    checkMatch: "**/checks/**/*.check.ts",
    ignoreDirectoriesMatch: [],
    browserChecks: {
      frequency: Frequency.EVERY_10M,
      testMatch: "**/checks/**/*.spec.ts",
    },
  },
  cli: {
    runLocation: "eu-central-1",
  },
});
