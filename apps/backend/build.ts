import { bunPluginPino } from "bun-plugin-pino";
import { workflowTransformPlugin } from "./workflowTransform";
import { sentryBunPlugin } from "./sentryPlugin";
import { execSync } from "child_process";

const commitHash = execSync("git rev-parse --short HEAD").toString().replace("\n", "");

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
  plugins: [
    bunPluginPino({ transports: ["@axiomhq/pino"] }),
    workflowTransformPlugin(),
    sentryBunPlugin({
      project: "backend",
      org: "reintersect",
      authToken: process.env.SENTRY_AUTH_TOKEN,
      release: {
        name: commitHash,
        inject: true,
      },
      sourcemaps: {
        filesToDeleteAfterUpload: ["dist/server/*.js.map"],
      },
    }),
  ],
});
