import type { BuildOptions, Plugin } from "esbuild";
import type { CliMissingDependencyError } from "./errors";
import { Array, Context, Effect, Layer, Option, Schema, Stream } from "effect";
import { WORKERD_CONDITIONS } from "./constants";
import { CliBuildFailedError } from "./errors";
import { NodePlatform } from "./nodePlatform";

export type BundleTarget = "workerd" | "node";

export interface BundleOptions {
  readonly entrySource: string;
  readonly resolveDir: string;
  readonly outfile: string;
  readonly target: BundleTarget;
  readonly minify: boolean;
}

export type BundleOutcome =
  | { readonly _tag: "Started" }
  | { readonly _tag: "Built" }
  | { readonly _tag: "Failed"; readonly messages: ReadonlyArray<string> };

export interface BundlerShape {
  readonly build: (
    options: BundleOptions,
  ) => Effect.Effect<void, CliBuildFailedError | CliMissingDependencyError>;
  readonly watch: (
    options: BundleOptions,
  ) => Stream.Stream<BundleOutcome, CliBuildFailedError | CliMissingDependencyError>;
}

export class Bundler extends Context.Tag("@reintersect/sdk/cli/Bundler")<Bundler, BundlerShape>() {}

const EsbuildMessageSchema = Schema.Struct({
  text: Schema.String,
  location: Schema.optional(
    Schema.NullOr(
      Schema.Struct({ file: Schema.String, line: Schema.Number, column: Schema.Number }),
    ),
  ),
});
type EsbuildMessage = typeof EsbuildMessageSchema.Type;

const EsbuildFailureSchema = Schema.Struct({ errors: Schema.Array(EsbuildMessageSchema) });

const NODE_REQUIRE_SHIM =
  'import { createRequire as __reintersectRequire } from "node:module";\nconst require = __reintersectRequire(import.meta.url);';

const formatMessage = ({ text, location }: EsbuildMessage) =>
  location ? `${location.file}:${location.line}:${location.column}: ${text}` : text;

const messagesOf = (cause: unknown) =>
  Option.match(Schema.decodeUnknownOption(EsbuildFailureSchema)(cause), {
    onNone: () => [cause instanceof Error ? cause.message : String(cause)],
    onSome: ({ errors }) => Array.map(errors, formatMessage),
  });

const targetOptions = (target: BundleTarget, builtins: ReadonlyArray<string>) =>
  target === "workerd"
    ? ({
        platform: "neutral",
        conditions: [...WORKERD_CONDITIONS],
        mainFields: ["browser", "module", "main"],
        external: [...builtins, ...Array.map(builtins, (name) => `node:${name}`), "cloudflare:*"],
      } satisfies BuildOptions)
    : ({
        platform: "node",
        target: "node20",
        banner: { js: NODE_REQUIRE_SHIM },
      } satisfies BuildOptions);

export type ImportAliases = Readonly<Record<string, string>>;

const makeBundler = (alias: ImportAliases) =>
  Effect.gen(function* () {
    const platform = yield* NodePlatform;

    const loaded = yield* Effect.cached(platform.importPackage("esbuild"));
    const optionsOf = ({ entrySource, resolveDir, outfile, target, minify }: BundleOptions) =>
      ({
        stdin: {
          contents: entrySource,
          resolveDir,
          sourcefile: "reintersect-entry.js",
          loader: "js",
        },
        bundle: true,
        format: "esm",
        outfile,
        minify,
        sourcemap: false,
        logLevel: "silent",
        alias: { ...alias },
        ...targetOptions(target, platform.builtinModules),
      }) satisfies BuildOptions;

    return {
      build: (options) =>
        Effect.gen(function* () {
          const module = yield* loaded;

          yield* Effect.tryPromise({
            try: () => module.build(optionsOf(options)),
            catch: (cause) => new CliBuildFailedError({ messages: messagesOf(cause) }),
          });
        }),
      watch: (options) =>
        Stream.asyncScoped<BundleOutcome, CliBuildFailedError | CliMissingDependencyError>((emit) =>
          Effect.gen(function* () {
            const module = yield* loaded;
            const plugin: Plugin = {
              name: "reintersect-dev",
              setup: (build) => {
                build.onStart(() => {
                  void emit.single({ _tag: "Started" });
                });
                build.onEnd((result) => {
                  void emit.single(
                    result.errors.length === 0
                      ? { _tag: "Built" }
                      : { _tag: "Failed", messages: Array.map(result.errors, formatMessage) },
                  );
                });
              },
            };
            const context = yield* Effect.acquireRelease(
              Effect.tryPromise({
                try: () => module.context({ ...optionsOf(options), plugins: [plugin] }),
                catch: (cause) => new CliBuildFailedError({ messages: messagesOf(cause) }),
              }),
              (started) => Effect.promise(() => started.dispose()),
            );

            yield* Effect.tryPromise({
              try: () => context.watch(),
              catch: (cause) => new CliBuildFailedError({ messages: messagesOf(cause) }),
            });
          }),
        ),
    } satisfies BundlerShape;
  });

export const BundlerLive = Layer.effect(Bundler, makeBundler({}));

export const bundlerWithAliases = (alias: ImportAliases) =>
  Layer.effect(Bundler, makeBundler(alias));
