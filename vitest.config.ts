import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    projects: [
      "packages/*",
      "apps/*",
      "!packages/prisma-extension-redis",
      "!packages/frecency",
      "!packages/database",
      "!apps/motion-videos",
      "!**/*.tsbuildinfo",
    ],
  },
});
