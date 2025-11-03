import { bunPluginPino } from "bun-plugin-pino";

await Bun.build({
  outdir: "dist",
  sourcemap: true,
  minify: true,
  entrypoints: [
    "./src/worker/index.ts",
    "./dist/@axiomhq-pino.js",
    "./dist/pino-file.js",
    "./dist/pino-worker.js",
    "./dist/thread-stream-worker.js",
  ],
  minifyWhitespace: true,
  minifySyntax: true,
  target: "bun",
  compile: {
    target: "bun-linux-arm64",
    outfile: "worker",
  },
  plugins: [bunPluginPino({ transports: ["@axiomhq/pino"] })],
});
