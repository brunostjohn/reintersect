import { Command, type CommandExecutor } from "@effect/platform";
import { Chunk, Effect, pipe, Stream } from "effect";
import { type CommandOptions, StackCommandError, StackProcessError } from "#types";

const createCommand = (options: CommandOptions) => {
  const stdio = options.stdio ?? "inherit";

  return pipe(
    Command.make(options.command, ...options.args),
    Command.workingDirectory(options.cwd),
    Command.env(options.environment ?? {}),
    Command.stdin(stdio),
    Command.stdout(stdio),
    Command.stderr(stdio),
  );
};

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

export const commandExitCode = Effect.fn("devStack.commandExitCode")((options: CommandOptions) =>
  Command.exitCode(
    createCommand(options).pipe(Command.stdout("pipe"), Command.stderr("pipe")),
  ).pipe(
    Effect.map((exitCode) => Number(exitCode)),
    Effect.mapError((error) => commandFailure(options, error.message)),
  ),
);

export const runCommandResult = Effect.fn("devStack.runCommandResult")((options: CommandOptions) =>
  Effect.scoped(
    Command.start(createCommand(options).pipe(Command.stdout("pipe"), Command.stderr("pipe"))).pipe(
      Effect.flatMap((child) =>
        Effect.all(
          {
            exitCode: child.exitCode.pipe(Effect.map(Number)),
            stderr: child.stderr.pipe(
              Stream.decodeText(),
              Stream.runCollect,
              Effect.map(Chunk.join("")),
            ),
            stdout: child.stdout.pipe(
              Stream.decodeText(),
              Stream.runCollect,
              Effect.map(Chunk.join("")),
            ),
          },
          { concurrency: "unbounded" },
        ),
      ),
      Effect.mapError((error) => commandFailure(options, error.message)),
    ),
  ),
);

export const readCommand = Effect.fn("devStack.readCommand")((options: CommandOptions) =>
  runCommandResult(options).pipe(
    Effect.flatMap((result) =>
      result.exitCode === 0
        ? Effect.succeed(result.stdout.trim())
        : commandFailure(options, `Command exited with status ${result.exitCode}`, result.exitCode),
    ),
  ),
);

export const startCommand = Effect.fn("devStack.startCommand")((options: CommandOptions) =>
  Command.start(createCommand(options)).pipe(
    Effect.mapError((error) => commandFailure(options, error.message)),
  ),
);

interface SendSignalOptions {
  readonly operation: "probe" | "signal";
  readonly pid: number;
  readonly signal: NodeJS.Signals | 0;
  readonly target: number;
}

const sendSignal = ({ operation, pid, signal, target }: SendSignalOptions) =>
  Effect.try({
    try: () => process.kill(target, signal),
    catch: (error) =>
      new StackProcessError({
        code: errorCode(error),
        message: errorMessage(error),
        operation,
        pid,
      }),
  });

const probeTarget = (pid: number, target: number) =>
  sendSignal({ operation: "probe", pid, signal: 0, target }).pipe(
    Effect.as(true),
    Effect.catchTag("StackProcessError", (error) => {
      if (error.code === "ESRCH") return Effect.succeed(false);
      if (error.code === "EPERM") return Effect.succeed(true);
      return Effect.fail(error);
    }),
  );

const signalTarget = (options: SendSignalOptions) =>
  sendSignal(options).pipe(
    Effect.as(true),
    Effect.catchTag("StackProcessError", (error) =>
      error.code === "ESRCH" ? Effect.succeed(false) : Effect.fail(error),
    ),
  );

export const processIsAlive = Effect.fn("devStack.processIsAlive")((pid: number) =>
  probeTarget(pid, pid),
);

export const processGroupIsAlive = Effect.fn("devStack.processGroupIsAlive")((pid: number) =>
  probeTarget(pid, -pid),
);

interface SignalProcessOptions {
  readonly pid: number;
  readonly signal: NodeJS.Signals;
}

export const signalProcess = Effect.fn("devStack.signalProcess")(
  ({ pid, signal }: SignalProcessOptions) =>
    signalTarget({ operation: "signal", pid, signal, target: pid }),
);

export const signalProcessGroup = Effect.fn("devStack.signalProcessGroup")(
  ({ pid, signal }: SignalProcessOptions) =>
    signalTarget({ operation: "signal", pid, signal, target: -pid }),
);

const directChildProcessIds = Effect.fn("devStack.directChildProcessIds")(function* (
  cwd: string,
  pid: number,
) {
  const output = yield* readCommand({ command: "pgrep", args: ["-P", String(pid)], cwd }).pipe(
    Effect.catchTag("StackCommandError", (error) =>
      error.exitCode === 1 ? Effect.succeed("") : Effect.fail(error),
    ),
  );
  return output.split("\n").filter(Boolean).map(Number).filter(Number.isSafeInteger);
});

export const descendantProcessIds = (
  cwd: string,
  pid: number,
): Effect.Effect<ReadonlyArray<number>, StackCommandError, CommandExecutor.CommandExecutor> =>
  directChildProcessIds(cwd, pid).pipe(
    Effect.flatMap((direct) =>
      Effect.forEach(direct, (childPid) => descendantProcessIds(cwd, childPid)).pipe(
        Effect.map((nested) => [...nested.flat(), ...direct]),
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
    processCwd
      .split("\n")
      .some((entry) => entry === `n${expectedCwd}` || entry === `n${expectedCwd} (deleted)`) &&
    token.split("\n").includes(`n${tokenPath}`);

  return matches ? { _tag: "Verified" as const } : { _tag: "IdentityMismatch" as const };
});
