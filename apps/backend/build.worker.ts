import { bunPluginPino } from "bun-plugin-pino";

await Bun.build({
  outdir: "dist",
  sourcemap: true,
  minify: true,
  entrypoints: ["./src/worker/index.ts"],
  minifyWhitespace: true,
  minifySyntax: true,
  target: "bun",
  compile: {
    target: "bun-linux-arm64",
    outfile: "worker",
  },
  plugins: [bunPluginPino({ transports: ["@axiomhq/pino"] })],
});
