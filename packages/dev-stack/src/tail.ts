import { Console, Effect, Option } from "effect";
import { requireLease } from "#compose";
import { attachTmuxSession, captureTmuxPane, switchTmuxClient } from "#tmux";
import { ensureTmuxAvailable, verifyTmuxSession } from "#tmux-inspection";
import {
  type ActiveStackRuntime,
  StackConfigurationError,
  type StackLease,
  type StackLifecycle,
  type StackRuntime,
} from "#types";
import { followWatcherLog, readWatcherLog } from "#watcher-log";

interface TailStackOptions {
  readonly all: boolean;
  readonly follow: boolean;
  readonly lines: number;
}

type TmuxLifecycle = Extract<
  ActiveStackRuntime,
  { readonly _tag: "TmuxExited" | "TmuxRunning" | "TmuxStarting" }
>;

const tmuxLifecycle = (lifecycle: StackLifecycle | undefined): TmuxLifecycle | undefined => {
  const active = lifecycle?._tag === "Stopping" ? lifecycle.previous : lifecycle;
  if (
    active?._tag === "TmuxExited" ||
    active?._tag === "TmuxRunning" ||
    active?._tag === "TmuxStarting"
  ) {
    return active;
  }

  return undefined;
};

const capturedPaneOutput = Effect.fn("devStack.capturedPaneOutput")(function* (
  runtime: StackRuntime,
  lease: StackLease,
) {
  const lifecycle = tmuxLifecycle(lease.lifecycle);
  if (!lifecycle) {
    return yield* new StackConfigurationError({
      message: "No watcher log for this stack. Run pnpm stack start first.",
    });
  }

  yield* ensureTmuxAvailable(runtime);
  const verified = yield* verifyTmuxSession({ lease, lifecycle, runtime });
  if (!verified) {
    return yield* new StackConfigurationError({
      message: "Refusing to read an unverified tmux session",
    });
  }

  return yield* captureTmuxPane({ lifecycle, runtime });
});

export const tailStack = Effect.fn("devStack.tailStack")(function* (
  runtime: StackRuntime,
  options: TailStackOptions,
) {
  const lease = yield* requireLease(runtime);

  const log = yield* readWatcherLog(runtime, lease, options);
  if (Option.isSome(log)) {
    return yield* options.follow
      ? followWatcherLog(runtime, lease, options)
      : Console.log(log.value);
  }

  const output = yield* capturedPaneOutput(runtime, lease);
  return yield* Console.log(output);
});

export const attachStack = Effect.fn("devStack.attachStack")(function* (runtime: StackRuntime) {
  yield* ensureTmuxAvailable(runtime);
  const lease = yield* requireLease(runtime);
  const lifecycle = tmuxLifecycle(lease.lifecycle);
  if (!lifecycle) {
    return yield* new StackConfigurationError({
      message: "This stack has no tmux session. Run pnpm stack start first.",
    });
  }

  const verified = yield* verifyTmuxSession({ lease, lifecycle, runtime });
  if (!verified) {
    return yield* new StackConfigurationError({
      message: "Refusing to open an unverified tmux session",
    });
  }

  return yield* runtime.environment.TMUX
    ? switchTmuxClient({ lifecycle, runtime })
    : attachTmuxSession({ lifecycle, runtime });
});
