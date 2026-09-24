import { defineConfig } from "vitest/config";

export default defineConfig({
  resolve: { tsconfigPaths: true },
  test: {
    environment: "node",
    maxWorkers: 2,
    testTimeout: 15_000,
    include: [
      "src/previews/**/*.test.ts",
      "src/sandboxLeases/**/*.test.ts",
      "src/cors.test.ts",
      "src/routes/gifImage.test.ts",
    ],
  },
});
