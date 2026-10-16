import type { RunOptions, RunResult } from "./types";
import { Command, CommandExecutor } from "@effect/platform";
import { Context, Effect, Layer, Match, Stream } from "effect";
import { CreateEnvironment } from "./environment";
import { CreateCommandUnavailableError } from "./errors";

export interface ProcessRunnerShape {
  readonly run: (options: RunOptions) => Effect.Effect<RunResult, CreateCommandUnavailableError>;
}

export class ProcessRunner extends Context.Tag("create-reintersect/ProcessRunner")<
  ProcessRunner,
  ProcessRunnerShape
>() {}

export const ProcessRunnerLive = Layer.effect(
  ProcessRunner,
  Effect.gen(function* () {
    const executor = yield* CommandExecutor.CommandExecutor;
    const environment = yield* CreateEnvironment;

    const commandOf = ({ command, args, cwd }: RunOptions) =>
      Command.make(command, ...args).pipe(
        Command.workingDirectory(cwd),
        Command.runInShell(environment.windows),
      );
    const inherited = (options: RunOptions) =>
      executor
        .exitCode(
          commandOf(options).pipe(
            Command.stdin("inherit"),
            Command.stdout("inherit"),
            Command.stderr("inherit"),
          ),
        )
        .pipe(Effect.map((exitCode) => ({ exitCode: Number(exitCode), output: "" })));
    const captured = (options: RunOptions) =>
      executor.start(commandOf(options)).pipe(
        Effect.flatMap((process) =>
          Effect.all(
            {
              output: Stream.merge(process.stdout, process.stderr).pipe(
                Stream.decodeText(),
                Stream.mkString,
              ),
              exitCode: Effect.map(process.exitCode, Number),
            },
            { concurrency: "unbounded" },
          ),
        ),
        Effect.scoped,
      );
    const unavailable = (command: string) => () =>
      Effect.fail(new CreateCommandUnavailableError({ command }));

    return {
      run: (options) =>
        Match.value(options.output).pipe(
          Match.when("inherit", () => inherited(options)),
          Match.when("capture", () => captured(options)),
          Match.exhaustive,
          Effect.catchTags({
            BadArgument: unavailable(options.command),
            SystemError: unavailable(options.command),
          }),
        ),
    };
  }),
);
