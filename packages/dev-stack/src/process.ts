import { Command } from "@effect/platform";
import { Effect, pipe } from "effect";
import { type CommandOptions, StackCommandError, StackProcessError } from "#types";

const createCommand = (options: CommandOptions) =>
  pipe(
    Command.make(options.command, ...options.args),
    Command.workingDirectory(options.cwd),
    Command.env(options.environment ?? {}),
    Command.stdin("inherit"),
    Command.stdout("inherit"),
    Command.stderr("inherit"),
  );

const commandLabel = (options: CommandOptions) => [options.command, ...options.args].join(" ");

const commandFailure = (options: CommandOptions, message: string, exitCode = -1) =>
  new StackCommandError({
    command: commandLabel(options),
    exitCode,
    message,
  });

const errorCode = (error: unknown) => {
  if (typeof error !== "object" || error === null || !("code" in error)) return undefined;
  return typeof error.code === "string" ? error.code : undefined;
};

const errorMessage = (error: unknown) => (error instanceof Error ? error.message : String(error));

export const runCommand = Effect.fn("devStack.runCommand")((options: CommandOptions) =>
  Command.exitCode(createCommand(options)).pipe(
    Effect.flatMap((exitCode) => {
      const code = Number(exitCode);
      return code === 0
        ? Effect.void
        : new StackCommandError({
            command: commandLabel(options),
            exitCode: code,
            message: `Command exited with status ${code}`,
          });
    }),
    Effect.mapError((error) =>
      error._tag === "StackCommandError" ? error : commandFailure(options, error.message),
    ),
  ),
);

export const readCommand = Effect.fn("devStack.readCommand")((options: CommandOptions) =>
  Command.string(createCommand(options).pipe(Command.stdout("pipe"), Command.stderr("pipe"))).pipe(
    Effect.map((output) => output.trim()),
    Effect.mapError((error) => commandFailure(options, error.message)),
  ),
);

export const commandExitCode = Effect.fn("devStack.commandExitCode")((options: CommandOptions) =>
  Command.exitCode(
    createCommand(options).pipe(Command.stdout("pipe"), Command.stderr("pipe")),
  ).pipe(
    Effect.map((exitCode) => Number(exitCode)),
    Effect.mapError((error) => commandFailure(options, error.message)),
  ),
);

export const startCommand = Effect.fn("devStack.startCommand")((options: CommandOptions) =>
  Command.start(createCommand(options)).pipe(
    Effect.mapError((error) => commandFailure(options, error.message)),
  ),
);

export const processIsAlive = Effect.fn("devStack.processIsAlive")((pid: number) =>
  Effect.try({
    try: () => process.kill(pid, 0),
    catch: (error) =>
      new StackProcessError({
        code: errorCode(error),
        message: errorMessage(error),
        operation: "probe",
        pid,
      }),
  }).pipe(
    Effect.as(true),
    Effect.catchTag("StackProcessError", (error) => {
      if (error.code === "ESRCH") return Effect.succeed(false);
      if (error.code === "EPERM") return Effect.succeed(true);
      return Effect.fail(error);
    }),
  ),
);

interface SignalProcessOptions {
  readonly pid: number;
  readonly signal: NodeJS.Signals;
}

export const signalProcess = Effect.fn("devStack.signalProcess")(
  ({ pid, signal }: SignalProcessOptions) =>
    Effect.try({
      try: () => process.kill(pid, signal),
      catch: (error) =>
        new StackProcessError({
          code: errorCode(error),
          message: errorMessage(error),
          operation: "signal",
          pid,
        }),
    }).pipe(
      Effect.as(true),
      Effect.catchTag("StackProcessError", (error) =>
        error.code === "ESRCH" ? Effect.succeed(false) : Effect.fail(error),
      ),
    ),
);

interface VerifyManagedProcessOptions {
  readonly cwd: string;
  readonly expectedCwd: string;
  readonly pid: number;
  readonly tokenPath: string;
}

export const verifyManagedProcess = Effect.fn("devStack.verifyManagedProcess")(function* ({
  cwd,
  expectedCwd,
  pid,
  tokenPath,
}: VerifyManagedProcessOptions) {
  const alive = yield* processIsAlive(pid);
  if (!alive) return { _tag: "Missing" as const };

  const { processCwd, token } = yield* Effect.all({
    processCwd: readCommand({
      command: "lsof",
      args: ["-a", "-p", String(pid), "-d", "cwd", "-Fn"],
      cwd,
    }),
    token: readCommand({
      command: "lsof",
      args: ["-a", "-p", String(pid), "-Fn", "--", tokenPath],
      cwd,
    }),
  });

  const matches =
    processCwd.split("\n").includes(`n${expectedCwd}`) &&
    token.split("\n").includes(`n${tokenPath}`);

  return matches ? { _tag: "Verified" as const } : { _tag: "IdentityMismatch" as const };
});
