import { bunPluginPino } from "bun-plugin-pino";
import { workflowTransformPlugin } from "./workflowTransform";

await Bun.build({
  outdir: "dist/server",
  sourcemap: true,
  minify: true,
  entrypoints: ["./src/index.ts"],
  minifyWhitespace: true,
  minifySyntax: true,
  target: "bun",
  external: ["@axiomhq/pino", "ioredis", "pino", "postgres"],
  //   compile: {
  //     target: "bun-linux-arm64",
  //     outfile: "server",
  //   },
  plugins: [bunPluginPino({ transports: ["@axiomhq/pino"] }), workflowTransformPlugin()],
});
