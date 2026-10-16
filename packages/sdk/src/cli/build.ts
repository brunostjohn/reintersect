import type { BundleTarget } from "./bundler";
import type { CliProject } from "./project";
import { FileSystem, Path } from "@effect/platform";
import { Effect, type Option } from "effect";
import { CliOutput } from "#cli/ui/output";
import { DEFAULT_EXPORT_HINT, inspectApp, usesDefaultExport } from "./appModule";
import { requestedOrigin, runtimeRootFor } from "./auth";
import { Bundler } from "./bundler";
import { NODE_BUNDLE_FILE, WORKERD_BUNDLE_FILE } from "./constants";
import { nodeServerEntry, workerdEntry } from "./entries";
import { resolveProject } from "./project";

export interface BuildOptions {
  readonly target: BundleTarget;
  readonly entry: Option.Option<string>;
}

export const READ_APP_TASK = {
  id: "inspect",
  label: "Read your app",
  running: "Reading your app",
  done: "Read your app",
};

const BUNDLES = {
  workerd: { file: WORKERD_BUNDLE_FILE, source: workerdEntry, minify: true },
  node: { file: NODE_BUNDLE_FILE, source: nodeServerEntry, minify: false },
} as const satisfies Record<BundleTarget, unknown>;

export const buildBundle = Effect.fn("cli.build.bundle")(function* (
  project: CliProject,
  target: BundleTarget,
) {
  const bundler = yield* Bundler;
  const path = yield* Path.Path;

  const bundle = BUNDLES[target];
  const outfile = path.join(project.buildDirectory, bundle.file);

  yield* bundler.build({
    entrySource: bundle.source(project.entry),
    resolveDir: project.root,
    outfile,
    target,
    minify: bundle.minify,
  });

  return outfile;
});

export const build = Effect.fn("cli.build")(function* ({ target, entry }: BuildOptions) {
  const fs = yield* FileSystem.FileSystem;
  const path = yield* Path.Path;
  const output = yield* CliOutput;

  const project = yield* resolveProject(entry);
  const runtimeRoot = yield* requestedOrigin.pipe(Effect.flatMap(runtimeRootFor));
  const { app, outfile, kilobytes } = yield* output.tasks(
    {
      title: `Building for ${target}`,
      tasks: [
        READ_APP_TASK,
        {
          id: "bundle",
          label: `Bundle for ${target}`,
          running: `Bundling for ${target}`,
          done: `Bundled for ${target}`,
        },
      ],
    },
    (tasks) =>
      Effect.gen(function* () {
        const inspected = yield* tasks.run(
          "inspect",
          inspectApp({ project, directory: project.devDirectory, runtimeRoot }),
          ({ manifest }) => `${manifest.name} (${manifest.slug})`,
        );
        const built = yield* tasks.run(
          "bundle",
          buildBundle(project, target).pipe(
            Effect.flatMap((file) =>
              fs.stat(file).pipe(
                Effect.orDie,
                Effect.map((info) => ({
                  file,
                  kilobytes: Math.max(1, Math.round(Number(info.size) / 1024)),
                })),
              ),
            ),
          ),
          ({ kilobytes: size }) => `${size} KB`,
        );

        return { app: inspected, outfile: built.file, kilobytes: built.kilobytes };
      }),
  );
  const relative = path.relative(project.root, outfile);

  yield* Effect.when(output.message(DEFAULT_EXPORT_HINT, "info"), () => usesDefaultExport(app));
  yield* output.report({
    title: `Built ${relative} for ${target} (${kilobytes} KB).`,
    fields: [],
    notes: target === "node" ? [`Start it with node ${relative} (PORT defaults to 8787).`] : [],
    json: { file: relative, target, kilobytes, app: app.manifest.slug },
  });
});
