import { Console, Effect } from "effect";
import { requireLease } from "#compose";
import { attachTmuxSession, captureTmuxPane, switchTmuxClient } from "#tmux";
import { ensureTmuxAvailable, verifyTmuxSession } from "#tmux-inspection";
import {
  type ActiveStackRuntime,
  StackConfigurationError,
  type StackLifecycle,
  type StackRuntime,
} from "#types";

type TmuxLifecycle = Extract<
  ActiveStackRuntime,
  { readonly _tag: "TmuxExited" | "TmuxRunning" | "TmuxStarting" }
>;

const activeLifecycle = (lifecycle: StackLifecycle | undefined) =>
  lifecycle?._tag === "Stopping" ? lifecycle.previous : lifecycle;

const requireTmuxLifecycle = (lifecycle: StackLifecycle | undefined) => {
  const active = activeLifecycle(lifecycle);
  if (
    active?._tag === "TmuxExited" ||
    active?._tag === "TmuxRunning" ||
    active?._tag === "TmuxStarting"
  ) {
    return Effect.succeed(active satisfies TmuxLifecycle);
  }

  return Effect.fail(
    new StackConfigurationError({
      message: "This stack has no tmux session. Run pnpm stack start first.",
    }),
  );
};

export const tailStack = Effect.fn("devStack.tailStack")(function* (
  runtime: StackRuntime,
  print: boolean,
) {
  yield* ensureTmuxAvailable(runtime);
  const lease = yield* requireLease(runtime);
  const lifecycle = yield* requireTmuxLifecycle(lease.lifecycle);
  const verified = yield* verifyTmuxSession({ lease, lifecycle, runtime });
  if (!verified) {
    return yield* new StackConfigurationError({
      message: "Refusing to open an unverified tmux session",
    });
  }

  if (print) {
    const output = yield* captureTmuxPane({ lifecycle, runtime });
    return yield* Console.log(output);
  }

  return yield* runtime.environment.TMUX
    ? switchTmuxClient({ lifecycle, runtime })
    : attachTmuxSession({ lifecycle, runtime });
});
