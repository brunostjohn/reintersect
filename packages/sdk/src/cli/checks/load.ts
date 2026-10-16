import type { AppSpec } from "#app/specTypes";
import type { CliProject } from "#cli/project";
import type { CheckedApp } from "./types";
import { Path } from "@effect/platform";
import { ReintersectAppManifestSchema } from "@reintersect/api/apps";
import { Effect, Option, Schema } from "effect";
import { Bundler } from "#cli/bundler";
import { checkEntry } from "#cli/entries";
import { CliAppExportError } from "#cli/errors";
import { NodePlatform } from "#cli/nodePlatform";

const CHECK_FILE = "check.mjs";

const AppSpecShapeSchema = Schema.Struct({
  options: Schema.Struct({ slug: Schema.String, family: Schema.Literal("async", "effect") }),
  blocks: Schema.Array(Schema.Unknown),
  references: Schema.Array(Schema.Unknown),
  events: Schema.Array(Schema.Unknown),
  messageActions: Schema.Array(Schema.Unknown),
});

const isAppSpec = (value: unknown): value is AppSpec => Schema.is(AppSpecShapeSchema)(value);

const CheckModuleSchema = Schema.Struct({
  appExport: Schema.Literal("app", "default", "none"),
  app: Schema.optional(Schema.Struct({ "~spec": Schema.declare(isAppSpec) })),
  manifest: Schema.optional(
    Schema.Union(
      Schema.Struct({ ok: Schema.Literal(true), value: ReintersectAppManifestSchema }),
      Schema.Struct({ ok: Schema.Literal(false), message: Schema.String }),
    ),
  ),
});

export interface LoadCheckedAppOptions {
  readonly project: CliProject;
  readonly runtimeRoot: string;
}

export const loadCheckedApp = Effect.fn("cli.check.load")(function* ({
  project,
  runtimeRoot,
}: LoadCheckedAppOptions) {
  const bundler = yield* Bundler;
  const platform = yield* NodePlatform;
  const path = yield* Path.Path;

  const outfile = path.join(project.devDirectory, CHECK_FILE);
  const entry = path.relative(project.root, project.entry);

  yield* bundler.build({
    entrySource: checkEntry(project.entry, runtimeRoot),
    resolveDir: project.root,
    outfile,
    target: "node",
    minify: false,
  });

  const loaded = yield* platform.importFile(outfile);
  const decoded = yield* Schema.decodeUnknown(CheckModuleSchema)(loaded).pipe(
    Effect.mapError(() => new CliAppExportError({ file: entry })),
  );

  if (decoded.appExport === "none" || decoded.app === undefined) {
    return yield* new CliAppExportError({ file: entry });
  }

  const manifest = Option.fromNullable(decoded.manifest);

  return {
    entry,
    exportName: decoded.appExport,
    spec: decoded.app["~spec"],
    manifest: Option.flatMap(manifest, (result) =>
      result.ok ? Option.some(result.value) : Option.none(),
    ),
    manifestError: Option.flatMap(manifest, (result) =>
      result.ok ? Option.none() : Option.some(result.message),
    ),
  } satisfies CheckedApp;
});
