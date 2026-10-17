import type { NodeHandler } from "#app/node";
import type { CliProject } from "./project";
import { Path } from "@effect/platform";
import { type ReintersectAppManifest, ReintersectAppManifestSchema } from "@reintersect/api/apps";
import { Effect, type Option, Predicate, Schema } from "effect";
import { withAppOutputOnStderr } from "#cli/ui/output";
import { Bundler } from "./bundler";
import { inspectEntry } from "./entries";
import { CliAppExportError, CliAppLoadError } from "./errors";
import { NodePlatform } from "./nodePlatform";

export type CreateLocalHandler = (env: Readonly<Record<string, string>>) => NodeHandler;

export interface InspectedApp {
  readonly manifest: ReintersectAppManifest;
  readonly iconFile: Option.Option<string>;
  readonly exportName: "app" | "default";
  readonly createHandler: CreateLocalHandler;
}

const INSPECT_FILE = "inspect.mjs";

const AppExportSchema = Schema.Literal("app", "default", "none");

const IconFileSchema = Schema.OptionFromUndefinedOr(Schema.String);

const isCreateHandler = (value: unknown): value is CreateLocalHandler =>
  Predicate.isFunction(value);

export const inspectBundlePath = Effect.fn("cli.app.inspectPath")(function* (directory: string) {
  const path = yield* Path.Path;

  return path.join(directory, INSPECT_FILE);
});

export const loadInspectedApp = Effect.fn("cli.app.load")(function* (
  project: CliProject,
  file: string,
) {
  const platform = yield* NodePlatform;

  const loaded = yield* platform.importFile(file);
  const exportName = yield* Schema.decodeUnknown(AppExportSchema)(
    Reflect.get(Object(loaded), "appExport"),
  ).pipe(Effect.orElseSucceed(() => "none" as const));

  if (exportName === "none") return yield* new CliAppExportError({ file: project.entry });

  const manifest = yield* Schema.decodeUnknown(ReintersectAppManifestSchema)(
    Reflect.get(Object(loaded), "manifest"),
  ).pipe(
    Effect.mapError((error) => new CliAppLoadError({ file: project.entry, detail: error.message })),
  );
  const iconFile = yield* Schema.decodeUnknown(IconFileSchema)(
    Reflect.get(Object(loaded), "iconFile"),
  ).pipe(
    Effect.mapError(
      () =>
        new CliAppLoadError({ file: project.entry, detail: "its icon option isn't a file path." }),
    ),
  );
  const createHandler = Reflect.get(Object(loaded), "createHandler");

  if (!isCreateHandler(createHandler)) {
    return yield* new CliAppLoadError({
      file: project.entry,
      detail: "the CLI couldn't create a local handler for it.",
    });
  }

  return { manifest, iconFile, exportName, createHandler } satisfies InspectedApp;
});

export interface InspectAppOptions {
  readonly project: CliProject;
  readonly directory: string;
  readonly runtimeRoot: string;
}

export const inspectApp = Effect.fn("cli.app.inspect")(function* ({
  project,
  directory,
  runtimeRoot,
}: InspectAppOptions) {
  const bundler = yield* Bundler;

  const outfile = yield* inspectBundlePath(directory);

  yield* bundler.build({
    entrySource: inspectEntry(project.entry, runtimeRoot),
    resolveDir: project.root,
    outfile,
    target: "node",
    minify: false,
  });

  return yield* loadInspectedApp(project, outfile).pipe(withAppOutputOnStderr);
});

export const DEFAULT_EXPORT_HINT =
  "Export your app by name instead of as the default export: export const app = createReintersectApp(...)";

export const usesDefaultExport = (app: InspectedApp) => app.exportName === "default";
