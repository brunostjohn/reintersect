import type { HelpStyle } from "#cli/help/types";
import type { CliOutputShape } from "#cli/ui/types";
import { Command, ValidationError } from "@effect/cli";
import { FetchHttpClient, FileSystem, Path } from "@effect/platform";
import { Array, Console, Effect, Layer, Match, Option, Schema } from "effect";
import { HostCatalogLive } from "#cli/checks/hostValidator";
import { PublishedManifestsLive } from "#cli/checks/publishedManifests";
import { parseCommandLine } from "#cli/help/argv";
import { describeProblem, usageHint } from "#cli/help/problems";
import { REINTERSECT_NAMING, renderHelp } from "#cli/help/render";
import { helpStyleFor } from "#cli/help/style";
import { CliOutput, CliOutputLive } from "#cli/ui/output";
import { BundlerLive } from "./bundler";
import { COMMAND_SHAPES, reintersectCommand } from "./commands";
import { CLI_NAME } from "./constants";
import { CliCredentials } from "./credentials";
import { CliEnvironment, CliEnvironmentLive } from "./environment";
import { CliRequestFailedError } from "./errors";
import { NodePlatform, NodePlatformLive } from "./nodePlatform";
import { RelaySocketsLive } from "./relaySocket";
import { describeCliFailure } from "./report";
import { WorkerRuntimeLive } from "./workerRuntime";

const UNKNOWN_VERSION = "0.0.0";

const PackageVersionSchema = Schema.parseJson(Schema.Struct({ version: Schema.String }));

const cliVersion = Effect.gen(function* () {
  const fs = yield* FileSystem.FileSystem;
  const path = yield* Path.Path;

  const manifest = yield* path.fromFileUrl(new URL("../package.json", import.meta.url));
  const text = yield* fs.readFileString(manifest);

  return (yield* Schema.decodeUnknown(PackageVersionSchema)(text)).version;
}).pipe(Effect.orElseSucceed(() => UNKNOWN_VERSION));

const TaggedSchema = Schema.Struct({ _tag: Schema.String });

const tagOf = (error: unknown) =>
  error instanceof CliRequestFailedError
    ? error.tag
    : Option.match(Schema.decodeUnknownOption(TaggedSchema)(error), {
        onNone: () => "Unknown",
        onSome: ({ _tag }) => _tag,
      });

const USAGE_ERROR_TAG = "CliUsageError";

interface FailureContext {
  readonly output: CliOutputShape;
  readonly style: HelpStyle;
  readonly path: ReadonlyArray<string>;
}

const reportFailure =
  ({ output, style, path }: FailureContext) =>
  (error: unknown) =>
    Effect.if(ValidationError.isValidationError(error), {
      onTrue: () =>
        Console.error(style.dim(usageHint(REINTERSECT_NAMING, path))).pipe(Effect.as(1)),
      onFalse: () => output.failure(describeCliFailure(error), tagOf(error)).pipe(Effect.as(1)),
    });

export const CliCheckServicesLive = Layer.merge(HostCatalogLive, PublishedManifestsLive);

export const CliLive = CliCheckServicesLive.pipe(
  Layer.provideMerge(
    Layer.mergeAll(
      CliCredentials.Default,
      CliOutputLive,
      BundlerLive,
      WorkerRuntimeLive,
      RelaySocketsLive,
      FetchHttpClient.layer,
    ),
  ),
  Layer.provideMerge(Layer.merge(CliEnvironmentLive, NodePlatformLive)),
);

export const runCli = Effect.gen(function* () {
  const platform = yield* NodePlatform;
  const environment = yield* CliEnvironment;
  const output = yield* CliOutput;

  const version = yield* cliVersion;
  const style = helpStyleFor(platform.stdoutIsTTY && !environment.noColor);
  const line = parseCommandLine(COMMAND_SHAPES, Array.drop(platform.argv, 2));

  return yield* Match.value(line).pipe(
    Match.tagsExhaustive({
      Help: ({ path }) =>
        Console.log(renderHelp({ shapes: COMMAND_SHAPES, path, style })).pipe(Effect.as(0)),
      Invalid: ({ problem }) =>
        output
          .failure(describeProblem(problem, REINTERSECT_NAMING), USAGE_ERROR_TAG)
          .pipe(Effect.as(1)),
      Run: ({ path }) =>
        Command.run(reintersectCommand, { name: CLI_NAME, version, executable: CLI_NAME })(
          platform.argv,
        ).pipe(
          Effect.as(0),
          Effect.catchAll(reportFailure({ output, style, path })),
          Effect.catchAllDefect((defect) =>
            output.failure(describeCliFailure(defect), "Defect").pipe(Effect.as(1)),
          ),
        ),
    }),
  );
});
