import type { CliRunOptions } from "./types";
import { Command, CommandExecutor, FileSystem, Path } from "@effect/platform";
import { Array, Effect, Layer, Option, Stream } from "effect";
import { ReintersectCliNotFoundError, ReintersectCliSpawnError } from "./errors";
import { ReintersectCli } from "./services";

const CLI_BINARY = "reintersect";

const spawnFailed = ({ message }: { readonly message: string }) =>
  Effect.fail(new ReintersectCliSpawnError({ detail: message }));

export const ReintersectCliLive = Layer.effect(
  ReintersectCli,
  Effect.gen(function* () {
    const fs = yield* FileSystem.FileSystem;
    const path = yield* Path.Path;
    const executor = yield* CommandExecutor.CommandExecutor;

    const binaryIn = (directory: string) =>
      path.join(directory, "node_modules", ".bin", CLI_BINARY);
    const ancestorsOf = (directory: string) =>
      Array.unfold(
        Option.some(directory),
        Option.map((current: string) => {
          const parent = path.dirname(current);

          return [current, parent === current ? Option.none() : Option.some(parent)] as const;
        }),
      );
    const locate = (directory: string) =>
      Effect.findFirst(ancestorsOf(directory), (candidate) =>
        fs.exists(binaryIn(candidate)).pipe(Effect.orElseSucceed(() => false)),
      ).pipe(
        Effect.flatMap(
          Option.match({
            onNone: () => Effect.fail(new ReintersectCliNotFoundError({ directory })),
            onSome: (found) => Effect.succeed(binaryIn(found)),
          }),
        ),
      );
    const commandOf = (binary: string, { directory, args, env }: CliRunOptions) =>
      Command.make(binary, ...args).pipe(
        Command.workingDirectory(directory),
        Command.env(env),
        Command.stderr("inherit"),
      );

    return {
      capture: (options) =>
        locate(options.directory).pipe(
          Effect.flatMap((binary) => executor.start(commandOf(binary, options))),
          Effect.flatMap((process) =>
            Effect.all(
              {
                stdout: process.stdout.pipe(Stream.decodeText(), Stream.mkString),
                exitCode: process.exitCode.pipe(Effect.map(Number)),
              },
              { concurrency: "unbounded" },
            ),
          ),
          Effect.scoped,
          Effect.catchTags({ BadArgument: spawnFailed, SystemError: spawnFailed }),
        ),
    };
  }),
);
