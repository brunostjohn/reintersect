import type { StackRuntime } from "#types";
import { BunContext } from "@effect/platform-bun";
import { describe, expect, it } from "@effect/vitest";
import { Deferred, Effect, Fiber } from "effect";
import { beforeEach, vi } from "vitest";
import { createStackLease } from "#identity";
import { launchTmux } from "#start-tmux";

const mocks = vi.hoisted(() => ({
  claimStackLifecycle: vi.fn(),
  clearStackLifecycle: vi.fn(),
  createTmuxSession: vi.fn(),
  killTmuxSession: vi.fn(),
  replaceStackLifecycle: vi.fn(),
  startTmuxPane: vi.fn(),
}));

vi.mock("#compose", () => ({ requireLease: () => Effect.die("unused") }));
vi.mock("#development", () => ({
  waitForTmuxLifecycle: () => Effect.die("unused"),
}));
vi.mock("#ownership", () => ({
  ownershipToken: () => Effect.succeed("owner-token"),
}));
vi.mock("#profiles", () => ({ waitForHostServices: () => Effect.die("unused") }));
vi.mock("#process", () => ({ processIsAlive: () => Effect.die("unused") }));
vi.mock("#registry-lifecycle", () => ({
  claimStackLifecycle: mocks.claimStackLifecycle,
  clearStackLifecycle: mocks.clearStackLifecycle,
  replaceStackLifecycle: mocks.replaceStackLifecycle,
}));
vi.mock("#tmux", () => ({
  createTmuxSession: mocks.createTmuxSession,
  killTmuxSession: mocks.killTmuxSession,
  startTmuxPane: mocks.startTmuxPane,
}));
vi.mock("#tmux-inspection", () => ({
  inspectTmuxPane: () => Effect.die("unused"),
  recoverClaimedTmuxSession: () => Effect.die("unused"),
  verifyTmuxSession: () => Effect.die("unused"),
}));

const runtime: StackRuntime = {
  cwd: "/tmp/rei-launch-test",
  environment: {},
  pid: 123,
  stateDirectory: "/tmp/rei-launch-state",
};

const lease = createStackLease({
  createdAt: 1,
  ownerPid: runtime.pid,
  slot: 5,
  worktreePath: runtime.cwd,
});

beforeEach(() => {
  vi.clearAllMocks();
  mocks.claimStackLifecycle.mockReturnValue(Effect.void);
  mocks.clearStackLifecycle.mockReturnValue(Effect.void);
  mocks.killTmuxSession.mockReturnValue(Effect.void);
  mocks.replaceStackLifecycle.mockReturnValue(Effect.void);
});

describe("tmux launch", () => {
  it.effect("persists exact session identity before honoring interruption", () =>
    Effect.gen(function* () {
      const createStarted = yield* Deferred.make<void>();
      const allowCreate = yield* Deferred.make<void>();

      mocks.createTmuxSession.mockReturnValue(
        Deferred.succeed(createStarted, undefined).pipe(
          Effect.andThen(Deferred.await(allowCreate)),
          Effect.as({
            _tag: "TmuxStarting",
            ownershipToken: "owner-token",
            paneId: "%5",
            profiles: [],
            sessionId: "$5",
            sessionName: lease.projectName,
            windowName: "dev",
          }),
        ),
      );
      mocks.startTmuxPane.mockReturnValue(Effect.never);

      const launch = yield* launchTmux(runtime, lease, []).pipe(Effect.fork);
      yield* Deferred.await(createStarted);
      const interruption = yield* Fiber.interrupt(launch).pipe(Effect.fork);
      yield* Deferred.succeed(allowCreate, undefined);
      yield* Fiber.join(interruption);

      expect(mocks.claimStackLifecycle).toHaveBeenCalledOnce();
      expect(mocks.replaceStackLifecycle).toHaveBeenCalledOnce();
      expect(mocks.replaceStackLifecycle.mock.calls[0]?.[0].lifecycle).toMatchObject({
        _tag: "TmuxStarting",
        paneId: "%5",
        sessionId: "$5",
      });
      expect(mocks.clearStackLifecycle).not.toHaveBeenCalled();
    }).pipe(Effect.provide(BunContext.layer)),
  );
});
