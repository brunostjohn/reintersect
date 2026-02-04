import { defineConfig } from "tsdown";

export default defineConfig({
  entry: ["src/index.ts", "generatedZero/schema.ts", "generatedClient/client.ts"],
  tsconfig: "./tsconfig.json",
  dts: {
    resolver: "tsc",
  },
});
