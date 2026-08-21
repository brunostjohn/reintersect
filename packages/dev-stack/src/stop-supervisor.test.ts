import type { StackRuntime } from "#types";
import { BunContext } from "@effect/platform-bun";
import { describe, expect, it } from "@effect/vitest";
import { Deferred, Duration, Effect, Fiber, Ref, TestClock } from "effect";
import { beforeEach, vi } from "vitest";
import { createStackLease } from "#identity";
import { stopStack } from "#stop-supervisor";

const mocks = vi.hoisted(() => ({
  claimStackTeardown: vi.fn(),
  clearStackLifecycle: vi.fn(),
  downStackResources: vi.fn(),
  descendantProcessIds: vi.fn(),
  findStackLease: vi.fn(),
  processIsAlive: vi.fn(),
  releaseStack: vi.fn(),
  restoreStackLifecycle: vi.fn(),
  signalProcess: vi.fn(),
  verifyManagedProcess: vi.fn(),
}));

vi.mock("#ownership", () => ({ ownershipToken: () => Effect.succeed("teardown-owner") }));
vi.mock("#process", () => ({
  descendantProcessIds: mocks.descendantProcessIds,
  processIsAlive: mocks.processIsAlive,
  signalProcess: mocks.signalProcess,
  verifyManagedProcess: mocks.verifyManagedProcess,
}));
vi.mock("#registry", () => ({
  findStackLease: mocks.findStackLease,
  releaseStack: mocks.releaseStack,
}));
vi.mock("#registry-lifecycle", () => ({
  claimStackTeardown: mocks.claimStackTeardown,
  clearStackLifecycle: mocks.clearStackLifecycle,
  restoreStackLifecycle: mocks.restoreStackLifecycle,
}));
vi.mock("#stack", () => ({ downStackResources: mocks.downStackResources }));
vi.mock("#tmux", () => ({ killTmuxSession: () => Effect.die("unused") }));
vi.mock("#tmux-inspection", () => ({
  recoverClaimedTmuxSession: () => Effect.die("unused"),
  tmuxSessionExists: () => Effect.die("unused"),
  verifyTmuxSession: () => Effect.die("unused"),
}));

const runtime: StackRuntime = {
  cwd: "/tmp/rei-stop-test",
  environment: {},
  pid: 123,
  stateDirectory: "/tmp/rei-stop-state",
};

const lease = {
  ...createStackLease({
    createdAt: 1,
    ownerPid: runtime.pid,
    slot: 4,
    worktreePath: runtime.cwd,
  }),
  lifecycle: {
    _tag: "Foreground" as const,
    cwd: runtime.cwd,
    ownershipToken: "supervisor-owner",
    pid: 456,
    profiles: [],
    tokenPath: "/tmp/rei-stop-token",
  },
};

beforeEach(() => {
  vi.clearAllMocks();
  mocks.claimStackTeardown.mockReturnValue(Effect.succeed(lease));
  mocks.clearStackLifecycle.mockReturnValue(Effect.void);
  mocks.descendantProcessIds.mockReturnValue(Effect.succeed([]));
  mocks.downStackResources.mockReturnValue(Effect.void);
  mocks.findStackLease.mockReturnValue(Effect.succeed(lease));
  mocks.releaseStack.mockReturnValue(Effect.void);
  mocks.restoreStackLifecycle.mockReturnValue(Effect.void);
  mocks.verifyManagedProcess.mockReturnValue(Effect.succeed({ _tag: "Verified" }));
});

describe("stack destroy", () => {
  it.effect("continues teardown after TERM timeout and successful KILL", () =>
    Effect.gen(function* () {
      const termSent = yield* Deferred.make<void>();
      const killed = yield* Ref.make(false);

      mocks.processIsAlive.mockImplementation(() =>
        Ref.get(killed).pipe(Effect.map((wasKilled) => !wasKilled)),
      );
      mocks.signalProcess.mockImplementation(({ signal }: { readonly signal: NodeJS.Signals }) => {
        if (signal === "SIGKILL") {
          return Ref.set(killed, true).pipe(Effect.as(true));
        }
        return Deferred.succeed(termSent, undefined).pipe(Effect.as(true));
      });

      const stopping = yield* stopStack(runtime).pipe(Effect.fork);
      yield* Deferred.await(termSent);
      yield* TestClock.adjust(Duration.seconds(11));
      yield* Fiber.join(stopping);

      expect(mocks.signalProcess.mock.calls.map(([options]) => options.signal)).toStrictEqual([
        "SIGTERM",
        "SIGKILL",
      ]);
      expect(mocks.downStackResources).toHaveBeenCalledOnce();
      expect(mocks.releaseStack).toHaveBeenCalledWith(runtime.stateDirectory, runtime.cwd);
      expect(mocks.restoreStackLifecycle).not.toHaveBeenCalled();
    }).pipe(Effect.provide(BunContext.layer)),
  );

  it.effect("keeps the lease and clears only the lifecycle when retaining", () =>
    Effect.gen(function* () {
      mocks.processIsAlive.mockReturnValue(Effect.succeed(false));

      yield* stopStack(runtime, { retainLease: true });

      expect(mocks.downStackResources).toHaveBeenCalledOnce();
      expect(mocks.releaseStack).not.toHaveBeenCalled();
      expect(mocks.clearStackLifecycle).toHaveBeenCalledWith({
        ownershipToken: "teardown-owner",
        stateDirectory: runtime.stateDirectory,
        worktreePath: runtime.cwd,
      });
    }).pipe(Effect.provide(BunContext.layer)),
  );

  it.effect("signals verified controller descendants before the controller", () =>
    Effect.gen(function* () {
      mocks.descendantProcessIds.mockReturnValue(Effect.succeed([777]));
      mocks.processIsAlive.mockReturnValue(Effect.succeed(false));
      mocks.signalProcess.mockReturnValue(Effect.succeed(true));

      yield* stopStack(runtime);

      expect(
        mocks.signalProcess.mock.calls
          .filter(([options]) => options.signal === "SIGTERM")
          .map(([options]) => options.pid),
      ).toStrictEqual([777, lease.lifecycle.pid]);
    }).pipe(Effect.provide(BunContext.layer)),
  );
});
