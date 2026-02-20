import { defineConfig } from "tsdown";

export default defineConfig({
  entry: [
    "src/index.ts",
    "generatedZero/schema.ts",
    "generatedClient/client.ts",
    "generatedEffect/index.ts",
    "src/drizzle/index.ts",
    "src/drizzle/bun.ts",
  ],
  tsconfig: "./tsconfig.json",
});
