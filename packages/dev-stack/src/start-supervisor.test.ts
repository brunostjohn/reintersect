import type { StackLease, StackRuntime } from "#types";
import { BunContext } from "@effect/platform-bun";
import { describe, expect, it } from "@effect/vitest";
import { Effect, Exit } from "effect";
import { beforeEach, vi } from "vitest";
import { createStackLease } from "#identity";
import { startStack } from "#start-supervisor";

const mocks = vi.hoisted(() => ({
  claimStackLifecycle: vi.fn(),
  clearStackLifecycle: vi.fn(),
  createTmuxSession: vi.fn(),
  ensureTmuxAvailable: vi.fn(),
  findStackLease: vi.fn(),
  inspectTmuxPane: vi.fn(),
  requireLease: vi.fn(),
  stackIsPrepared: vi.fn(),
  startTmuxPane: vi.fn(),
  upStack: vi.fn(),
  verifyTmuxSession: vi.fn(),
  waitForHostServices: vi.fn(),
  waitForTmuxLifecycle: vi.fn(),
}));

vi.mock("#compose", () => ({
  registerAliases: () => Effect.void,
  requireLease: mocks.requireLease,
}));
vi.mock("#development", () => ({
  waitForTmuxLifecycle: mocks.waitForTmuxLifecycle,
}));
vi.mock("#ownership", () => ({
  ownershipToken: () => Effect.succeed("new-owner"),
}));
vi.mock("#profiles", async (importOriginal) => ({
  ...(await importOriginal()),
  waitForHostServices: mocks.waitForHostServices,
}));
vi.mock("#registry", () => ({ findStackLease: mocks.findStackLease }));
vi.mock("#registry-lifecycle", () => ({
  claimStackLifecycle: mocks.claimStackLifecycle,
  clearStackLifecycle: mocks.clearStackLifecycle,
  replaceStackLifecycle: () => Effect.void,
}));
vi.mock("#stack", () => ({
  stackIsPrepared: mocks.stackIsPrepared,
  upStack: mocks.upStack,
}));
vi.mock("#tmux", () => ({
  createTmuxSession: mocks.createTmuxSession,
  killTmuxSession: () => Effect.die("unused"),
  startTmuxPane: mocks.startTmuxPane,
}));
vi.mock("#tmux-inspection", () => ({
  ensureTmuxAvailable: mocks.ensureTmuxAvailable,
  inspectTmuxPane: mocks.inspectTmuxPane,
  recoverClaimedTmuxSession: () => Effect.die("unused"),
  verifyTmuxSession: mocks.verifyTmuxSession,
}));

const runtime: StackRuntime = {
  cwd: "/tmp/rei-start-test",
  environment: {},
  pid: 123,
  stateDirectory: "/tmp/rei-start-state",
};

const stackLease = (lifecycle: StackLease["lifecycle"]): StackLease => ({
  ...createStackLease({
    createdAt: 1,
    ownerPid: runtime.pid,
    slot: 3,
    worktreePath: runtime.cwd,
  }),
  lifecycle,
});

const tmuxIdentity = {
  ownershipToken: "owner",
  paneId: "%4",
  sessionId: "$3",
  sessionName: "rei-start-test",
  windowName: "dev",
};

beforeEach(() => {
  vi.clearAllMocks();
  mocks.claimStackLifecycle.mockReturnValue(Effect.die("unused"));
  mocks.clearStackLifecycle.mockReturnValue(Effect.die("unused"));
  mocks.createTmuxSession.mockReturnValue(Effect.die("unused"));
  mocks.ensureTmuxAvailable.mockReturnValue(Effect.void);
  mocks.inspectTmuxPane.mockReturnValue(
    Effect.succeed({ command: "pnpm", dead: false, exitCode: undefined }),
  );
  mocks.stackIsPrepared.mockReturnValue(Effect.succeed(true));
  mocks.startTmuxPane.mockReturnValue(Effect.void);
  mocks.verifyTmuxSession.mockReturnValue(Effect.succeed(true));
  mocks.waitForHostServices.mockReturnValue(Effect.void);
});

describe("detached stack start", () => {
  it.effect("is idempotent for a verified session with matching profiles", () =>
    Effect.gen(function* () {
      const lease = stackLease({
        _tag: "TmuxRunning",
        ...tmuxIdentity,
        cwd: runtime.cwd,
        pid: 321,
        profiles: ["connect"],
        tokenPath: "/tmp/supervisor-token",
      });
      mocks.findStackLease.mockReturnValue(Effect.succeed(lease));
      mocks.requireLease.mockReturnValue(Effect.succeed(lease));

      expect(yield* startStack(runtime, ["connect"])).toBe(lease);
      expect(mocks.verifyTmuxSession).toHaveBeenCalledOnce();
      expect(mocks.waitForHostServices).toHaveBeenCalledOnce();
      expect(mocks.upStack).not.toHaveBeenCalled();
      expect(mocks.startTmuxPane).not.toHaveBeenCalled();
    }).pipe(Effect.provide(BunContext.layer)),
  );

  it.effect("rejects a different profile set without launching another watcher", () =>
    Effect.gen(function* () {
      const lease = stackLease({
        _tag: "TmuxRunning",
        ...tmuxIdentity,
        cwd: runtime.cwd,
        pid: 321,
        profiles: ["connect"],
        tokenPath: "/tmp/supervisor-token",
      });
      mocks.findStackLease.mockReturnValue(Effect.succeed(lease));
      mocks.requireLease.mockReturnValue(Effect.succeed(lease));

      const exit = yield* startStack(runtime, []).pipe(Effect.exit);
      expect(Exit.isFailure(exit)).toBe(true);
      expect(mocks.waitForHostServices).not.toHaveBeenCalled();
      expect(mocks.upStack).not.toHaveBeenCalled();
      expect(mocks.startTmuxPane).not.toHaveBeenCalled();
    }).pipe(Effect.provide(BunContext.layer)),
  );

  it.effect("rejects teardown before inspecting or provisioning infrastructure", () =>
    Effect.gen(function* () {
      const lease = stackLease({
        _tag: "Stopping",
        ownershipToken: "stop-owner",
        previous: {
          _tag: "TmuxRunning",
          ...tmuxIdentity,
          cwd: runtime.cwd,
          pid: 321,
          profiles: [],
          tokenPath: "/tmp/supervisor-token",
        },
      });
      mocks.findStackLease.mockReturnValue(Effect.succeed(lease));

      const exit = yield* startStack(runtime, []).pipe(Effect.exit);
      expect(Exit.isFailure(exit)).toBe(true);
      expect(mocks.stackIsPrepared).not.toHaveBeenCalled();
      expect(mocks.upStack).not.toHaveBeenCalled();
      expect(mocks.requireLease).not.toHaveBeenCalled();
    }).pipe(Effect.provide(BunContext.layer)),
  );

  it.effect("respawns a retained exited pane without reprovisioning", () =>
    Effect.gen(function* () {
      const exited = stackLease({
        _tag: "TmuxExited",
        ...tmuxIdentity,
        exitCode: 1,
        profiles: ["connect"],
      });
      const running = stackLease({
        _tag: "TmuxRunning",
        ...tmuxIdentity,
        cwd: runtime.cwd,
        pid: 456,
        profiles: ["connect"],
        tokenPath: "/tmp/respawned-token",
      });
      mocks.findStackLease.mockReturnValue(Effect.succeed(exited));
      mocks.requireLease
        .mockReturnValueOnce(Effect.succeed(exited))
        .mockReturnValueOnce(Effect.succeed(running));
      mocks.waitForTmuxLifecycle.mockReturnValue(Effect.succeed(running.lifecycle));

      expect(yield* startStack(runtime, ["connect"])).toBe(running);
      expect(mocks.startTmuxPane).toHaveBeenCalledOnce();
      expect(mocks.upStack).not.toHaveBeenCalled();
    }).pipe(Effect.provide(BunContext.layer)),
  );

  it.effect("reprovisions a persisted lease when its exact Compose services are absent", () =>
    Effect.gen(function* () {
      const lease = stackLease({
        _tag: "TmuxRunning",
        ...tmuxIdentity,
        cwd: runtime.cwd,
        pid: 321,
        profiles: [],
        tokenPath: "/tmp/supervisor-token",
      });
      mocks.findStackLease.mockReturnValue(Effect.succeed(lease));
      mocks.stackIsPrepared.mockReturnValue(Effect.succeed(false));
      mocks.upStack.mockReturnValue(Effect.succeed({ created: false, lease }));
      mocks.requireLease.mockReturnValue(Effect.succeed(lease));

      yield* startStack(runtime, []);
      expect(mocks.upStack).toHaveBeenCalledOnce();
      expect(mocks.waitForHostServices).toHaveBeenCalledOnce();
    }).pipe(Effect.provide(BunContext.layer)),
  );

  it.effect("respawns a retained dead pane even when the registry still says running", () =>
    Effect.gen(function* () {
      const staleRunning = stackLease({
        _tag: "TmuxRunning",
        ...tmuxIdentity,
        cwd: runtime.cwd,
        pid: 321,
        profiles: ["connect"],
        tokenPath: "/tmp/supervisor-token",
      });
      const resumedRunning = stackLease({
        _tag: "TmuxRunning",
        ...tmuxIdentity,
        cwd: runtime.cwd,
        pid: 654,
        profiles: ["connect"],
        tokenPath: "/tmp/resumed-token",
      });
      mocks.findStackLease.mockReturnValue(Effect.succeed(staleRunning));
      mocks.requireLease
        .mockReturnValueOnce(Effect.succeed(staleRunning))
        .mockReturnValueOnce(Effect.succeed(resumedRunning));
      mocks.inspectTmuxPane.mockReturnValue(
        Effect.succeed({ command: "pnpm", dead: true, exitCode: 137 }),
      );
      mocks.waitForTmuxLifecycle.mockReturnValue(Effect.succeed(resumedRunning.lifecycle));

      expect(yield* startStack(runtime, ["connect"])).toBe(resumedRunning);
      expect(mocks.startTmuxPane).toHaveBeenCalledOnce();
      expect(mocks.upStack).not.toHaveBeenCalled();
    }).pipe(Effect.provide(BunContext.layer)),
  );

  it.effect("clears a dead foreground watcher and launches the tmux stack", () =>
    Effect.gen(function* () {
      const abandoned = stackLease({
        _tag: "Foreground",
        cwd: runtime.cwd,
        ownershipToken: "foreground-owner",
        pid: 999_999_999,
        profiles: [],
        tokenPath: "/tmp/foreground-token",
      });
      const running = stackLease({
        _tag: "TmuxRunning",
        ...tmuxIdentity,
        cwd: runtime.cwd,
        pid: 654,
        profiles: [],
        tokenPath: "/tmp/launched-token",
      });
      mocks.findStackLease.mockReturnValue(Effect.succeed(abandoned));
      mocks.requireLease
        .mockReturnValueOnce(Effect.succeed(abandoned))
        .mockReturnValueOnce(Effect.succeed(running));
      mocks.claimStackLifecycle.mockReturnValue(Effect.void);
      mocks.clearStackLifecycle.mockReturnValue(Effect.void);
      mocks.createTmuxSession.mockReturnValue(
        Effect.succeed({ _tag: "TmuxStarting", ...tmuxIdentity, profiles: [] }),
      );
      mocks.waitForTmuxLifecycle.mockReturnValue(Effect.succeed(running.lifecycle));

      expect(yield* startStack(runtime, [])).toBe(running);
      expect(mocks.clearStackLifecycle).toHaveBeenCalledOnce();
      expect(mocks.startTmuxPane).toHaveBeenCalledOnce();
    }).pipe(Effect.provide(BunContext.layer)),
  );

  it.effect("refuses to start over a live foreground watcher", () =>
    Effect.gen(function* () {
      const foreground = stackLease({
        _tag: "Foreground",
        cwd: runtime.cwd,
        ownershipToken: "foreground-owner",
        pid: process.pid,
        profiles: [],
        tokenPath: "/tmp/foreground-token",
      });
      mocks.findStackLease.mockReturnValue(Effect.succeed(foreground));
      mocks.requireLease.mockReturnValue(Effect.succeed(foreground));

      const error = yield* startStack(runtime, []).pipe(Effect.flip);

      expect(error).toMatchObject({
        _tag: "StackConfigurationError",
        message: `Stack is running a foreground watcher (pid ${process.pid}); stop it first`,
      });
      expect(mocks.clearStackLifecycle).not.toHaveBeenCalled();
      expect(mocks.startTmuxPane).not.toHaveBeenCalled();
    }).pipe(Effect.provide(BunContext.layer)),
  );
});
