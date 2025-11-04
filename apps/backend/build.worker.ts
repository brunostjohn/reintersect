import { bunPluginPino } from "bun-plugin-pino";

await Bun.build({
  outdir: "dist/worker",
  sourcemap: true,
  minify: true,
  entrypoints: ["./src/worker/index.ts"],
  minifyWhitespace: true,
  minifySyntax: true,
  target: "bun",
  external: ["@axiomhq/pino", "ioredis", "pino", "postgres"],
  plugins: [bunPluginPino({ transports: ["@axiomhq/pino"] })],
});
