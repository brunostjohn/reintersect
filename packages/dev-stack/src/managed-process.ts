import type { CommandExecutor } from "@effect/platform";
import type { CommandOptions, StackProcessError } from "#types";
import { Console, Duration, Effect, Schedule, Stream } from "effect";
import {
  processGroupIsAlive,
  processIsAlive,
  signalProcess,
  signalProcessGroup,
  startCommand,
} from "#process";

const TERMINATION_SCHEDULE = Schedule.spaced(Duration.millis(100)).pipe(
  Schedule.intersect(Schedule.recurs(30)),
);

const pollUntilExited = (probe: Effect.Effect<boolean, StackProcessError>) =>
  probe.pipe(
    Effect.repeat({ schedule: TERMINATION_SCHEDULE, until: (alive) => !alive }),
    Effect.zipRight(probe),
  );

interface TerminationOptions {
  readonly kill: Effect.Effect<boolean, StackProcessError>;
  readonly probe: Effect.Effect<boolean, StackProcessError>;
  readonly terminate: Effect.Effect<boolean, StackProcessError>;
}

const escalateTermination = Effect.fn("devStack.escalateTermination")(function* (
  options: TerminationOptions,
) {
  yield* options.terminate;

  if (!(yield* pollUntilExited(options.probe))) return true;

  yield* options.kill;
  return !(yield* pollUntilExited(options.probe));
});

export const terminateProcess = Effect.fn("devStack.terminateProcess")((pid: number) =>
  escalateTermination({
    kill: signalProcess({ pid, signal: "SIGKILL" }),
    probe: processIsAlive(pid),
    terminate: signalProcess({ pid, signal: "SIGTERM" }),
  }),
);

export const terminateProcessGroup = Effect.fn("devStack.terminateProcessGroup")((pid: number) =>
  escalateTermination({
    kill: signalProcessGroup({ pid, signal: "SIGKILL" }),
    probe: processGroupIsAlive(pid),
    terminate: signalProcessGroup({ pid, signal: "SIGTERM" }),
  }),
);

const forwardOutput = (label: string, output: CommandExecutor.Process["stdout"]) =>
  output.pipe(
    Stream.decodeText(),
    Stream.splitLines,
    Stream.runForEach((line) => Console.log(`[${label}] ${line}`)),
    Effect.ignore,
  );

interface ManagedProcessOptions extends CommandOptions {
  readonly label: string;
}

export const startManagedProcess = Effect.fn("devStack.startManagedProcess")(function* ({
  label,
  ...options
}: ManagedProcessOptions) {
  const managed = yield* startCommand({ ...options, stdio: "pipe" });
  yield* Effect.forkScoped(forwardOutput(label, managed.stdout));
  yield* Effect.forkScoped(forwardOutput(label, managed.stderr));
  yield* Effect.addFinalizer(() =>
    terminateProcessGroup(Number(managed.pid)).pipe(
      Effect.tapErrorCause((cause) =>
        Effect.logWarning(`Failed to terminate the ${label} process group`, cause),
      ),
      Effect.ignore,
    ),
  );

  return managed;
});
