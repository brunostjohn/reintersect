import type { StackLease, StackRuntime } from "#types";
import { BunContext } from "@effect/platform-bun";
import { describe, expect, it } from "@effect/vitest";
import { Duration, Effect, Exit, Fiber, TestClock } from "effect";
import { beforeEach, vi } from "vitest";
import { createStackLease, sharedPort } from "#identity";
import { restartStack, startStack } from "#start-supervisor";

const mocks = vi.hoisted(() => ({
  claimStackLifecycle: vi.fn(),
  clearStackLifecycle: vi.fn(),
  createTmuxSession: vi.fn(),
  currentStackSource: vi.fn(),
  ensureTmuxAvailable: vi.fn(),
  findStackLease: vi.fn(),
  hostServicesHealthy: vi.fn(),
  inspectTmuxPane: vi.fn(),
  requireLease: vi.fn(),
  reclaimPorts: vi.fn(),
  stackIsPrepared: vi.fn(),
  startTmuxPane: vi.fn(),
  stopStack: vi.fn(),
  upStack: vi.fn(),
  updateStackSource: vi.fn(),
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
vi.mock("#health", () => ({ hostServicesHealthy: mocks.hostServicesHealthy }));
vi.mock("#ports", () => ({ reclaimPorts: mocks.reclaimPorts }));
vi.mock("#ownership", () => ({
  ownershipToken: () => Effect.succeed("new-owner"),
}));
vi.mock("#profiles", async (importOriginal) => ({
  ...(await importOriginal()),
  waitForHostServices: mocks.waitForHostServices,
}));
vi.mock("#registry", () => ({
  findStackLease: mocks.findStackLease,
  updateStackSource: mocks.updateStackSource,
}));
vi.mock("#registry-lifecycle", () => ({
  claimStackLifecycle: mocks.claimStackLifecycle,
  clearStackLifecycle: mocks.clearStackLifecycle,
  replaceStackLifecycle: () => Effect.void,
}));
vi.mock("#stack", () => ({
  stackIsPrepared: mocks.stackIsPrepared,
  upStack: mocks.upStack,
}));
vi.mock("#source", () => ({ currentStackSource: mocks.currentStackSource }));
vi.mock("#stop-supervisor", () => ({ stopStack: mocks.stopStack }));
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

const source = {
  databaseHash: "database",
  head: "head",
  workspaceHash: "workspace",
};

const stackLease = (lifecycle: StackLease["lifecycle"]): StackLease => ({
  ...createStackLease({
    createdAt: 1,
    ownerPid: runtime.pid,
    source,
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
  mocks.currentStackSource.mockReturnValue(Effect.succeed(source));
  mocks.ensureTmuxAvailable.mockReturnValue(Effect.void);
  mocks.inspectTmuxPane.mockReturnValue(
    Effect.succeed({ command: "pnpm", dead: false, exitCode: undefined }),
  );
  mocks.hostServicesHealthy.mockReturnValue(Effect.succeed({ healthy: true, missing: [] }));
  mocks.stackIsPrepared.mockReturnValue(Effect.succeed(true));
  mocks.startTmuxPane.mockReturnValue(Effect.void);
  mocks.stopStack.mockReturnValue(Effect.void);
  mocks.reclaimPorts.mockReturnValue(Effect.void);
  mocks.updateStackSource.mockReturnValue(Effect.die("unused"));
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
        profiles: ["landing"],
        tokenPath: "/tmp/supervisor-token",
      });
      mocks.findStackLease.mockReturnValue(Effect.succeed(lease));
      mocks.requireLease.mockReturnValue(Effect.succeed(lease));

      expect(yield* startStack(runtime, ["landing"])).toBe(lease);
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
        profiles: ["landing"],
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

  it.effect("refuses reuse when database inputs drift", () =>
    Effect.gen(function* () {
      const lease = {
        ...stackLease({
          _tag: "TmuxRunning" as const,
          ...tmuxIdentity,
          cwd: runtime.cwd,
          pid: 321,
          profiles: [],
          tokenPath: "/tmp/supervisor-token",
        }),
        source: { ...source, databaseHash: "old-database" },
      };
      mocks.findStackLease.mockReturnValue(Effect.succeed(lease));

      const error = yield* startStack(runtime, []).pipe(Effect.flip);

      expect(error).toMatchObject({
        _tag: "StackConfigurationError",
        message: expect.stringContaining("Database schema inputs changed"),
      });
      expect(mocks.stopStack).not.toHaveBeenCalled();
      expect(mocks.stackIsPrepared).not.toHaveBeenCalled();
      expect(mocks.upStack).not.toHaveBeenCalled();
    }).pipe(Effect.provide(BunContext.layer)),
  );

  it.effect("restarts only the watcher when checkout inputs drift", () =>
    Effect.gen(function* () {
      const stale = {
        ...stackLease({
          _tag: "TmuxRunning" as const,
          ...tmuxIdentity,
          cwd: runtime.cwd,
          pid: 321,
          profiles: [],
          tokenPath: "/tmp/supervisor-token",
        }),
        source: { ...source, head: "old-head", workspaceHash: "old-workspace" },
      };
      const refreshed = { ...stale, lifecycle: undefined, source };
      const running = stackLease({
        _tag: "TmuxRunning",
        ...tmuxIdentity,
        cwd: runtime.cwd,
        pid: 456,
        profiles: [],
        tokenPath: "/tmp/restarted-token",
      });
      mocks.findStackLease.mockReturnValue(Effect.succeed(stale));
      mocks.updateStackSource.mockReturnValue(Effect.succeed(refreshed));
      mocks.requireLease
        .mockReturnValueOnce(Effect.succeed(refreshed))
        .mockReturnValueOnce(Effect.succeed(running));
      mocks.claimStackLifecycle.mockReturnValue(Effect.void);
      mocks.createTmuxSession.mockReturnValue(
        Effect.succeed({ _tag: "TmuxStarting", ...tmuxIdentity, profiles: [] }),
      );
      mocks.waitForTmuxLifecycle.mockReturnValue(Effect.succeed(running.lifecycle));

      expect(yield* startStack(runtime, [])).toBe(running);
      expect(mocks.stopStack).toHaveBeenCalledWith(runtime, {
        retainLease: true,
        retainResources: true,
      });
      expect(mocks.startTmuxPane).toHaveBeenCalledOnce();
      expect(mocks.upStack).not.toHaveBeenCalled();
    }).pipe(Effect.provide(BunContext.layer)),
  );

  it.effect("restarts the watcher when persisted URLs still use localhost", () =>
    Effect.gen(function* () {
      const stale = {
        ...stackLease({
          _tag: "TmuxRunning" as const,
          ...tmuxIdentity,
          cwd: runtime.cwd,
          pid: 321,
          profiles: [],
          tokenPath: "/tmp/supervisor-token",
        }),
        urls: {
          ...stackLease(undefined).urls,
          dashboard: stackLease(undefined).urls.dashboard.replace(".local:", ".localhost:"),
        },
      };
      const refreshed = {
        ...stale,
        lifecycle: undefined,
        source,
        urls: stackLease(undefined).urls,
      };
      const running = stackLease({
        _tag: "TmuxRunning",
        ...tmuxIdentity,
        cwd: runtime.cwd,
        pid: 456,
        profiles: [],
        tokenPath: "/tmp/restarted-token",
      });
      mocks.findStackLease.mockReturnValue(Effect.succeed(stale));
      mocks.updateStackSource.mockReturnValue(Effect.succeed(refreshed));
      mocks.requireLease
        .mockReturnValueOnce(Effect.succeed(refreshed))
        .mockReturnValueOnce(Effect.succeed(running));
      mocks.claimStackLifecycle.mockReturnValue(Effect.void);
      mocks.createTmuxSession.mockReturnValue(
        Effect.succeed({ _tag: "TmuxStarting", ...tmuxIdentity, profiles: [] }),
      );
      mocks.waitForTmuxLifecycle.mockReturnValue(Effect.succeed(running.lifecycle));

      expect(yield* startStack(runtime, [])).toBe(running);
      expect(mocks.stopStack).toHaveBeenCalledWith(runtime, {
        retainLease: true,
        retainResources: true,
      });
      expect(mocks.startTmuxPane).toHaveBeenCalledOnce();
      expect(mocks.upStack).not.toHaveBeenCalled();
    }).pipe(Effect.provide(BunContext.layer)),
  );

  it.effect("restarts old URL watchers even without a source fingerprint", () =>
    Effect.gen(function* () {
      const stale = {
        ...stackLease({
          _tag: "TmuxRunning" as const,
          ...tmuxIdentity,
          cwd: runtime.cwd,
          pid: 321,
          profiles: [],
          tokenPath: "/tmp/supervisor-token",
        }),
        source: undefined,
        urls: {
          ...stackLease(undefined).urls,
          dashboard: stackLease(undefined).urls.dashboard.replace(".local:", ".localhost:"),
        },
      };
      const refreshed = {
        ...stale,
        lifecycle: undefined,
        source,
        urls: stackLease(undefined).urls,
      };
      const running = stackLease({
        _tag: "TmuxRunning",
        ...tmuxIdentity,
        cwd: runtime.cwd,
        pid: 456,
        profiles: [],
        tokenPath: "/tmp/restarted-token",
      });
      mocks.findStackLease.mockReturnValue(Effect.succeed(stale));
      mocks.updateStackSource.mockReturnValue(Effect.succeed(refreshed));
      mocks.requireLease
        .mockReturnValueOnce(Effect.succeed(refreshed))
        .mockReturnValueOnce(Effect.succeed(running));
      mocks.claimStackLifecycle.mockReturnValue(Effect.void);
      mocks.createTmuxSession.mockReturnValue(
        Effect.succeed({ _tag: "TmuxStarting", ...tmuxIdentity, profiles: [] }),
      );
      mocks.waitForTmuxLifecycle.mockReturnValue(Effect.succeed(running.lifecycle));

      expect(yield* startStack(runtime, [])).toBe(running);
      expect(mocks.stopStack).toHaveBeenCalledWith(runtime, {
        retainLease: true,
        retainResources: true,
      });
      expect(mocks.startTmuxPane).toHaveBeenCalledOnce();
      expect(mocks.upStack).not.toHaveBeenCalled();
    }).pipe(Effect.provide(BunContext.layer)),
  );

  it.effect("restarts only the watcher when required listeners are missing", () =>
    Effect.gen(function* () {
      const stale = stackLease({
        _tag: "TmuxRunning",
        ...tmuxIdentity,
        cwd: runtime.cwd,
        pid: 321,
        profiles: [],
        tokenPath: "/tmp/supervisor-token",
      });
      const running = stackLease({
        _tag: "TmuxRunning",
        ...tmuxIdentity,
        cwd: runtime.cwd,
        pid: 456,
        profiles: [],
        tokenPath: "/tmp/restarted-token",
      });
      mocks.findStackLease.mockReturnValue(Effect.succeed(stale));
      mocks.requireLease
        .mockReturnValueOnce(Effect.succeed(stale))
        .mockReturnValueOnce(Effect.succeed(running));
      mocks.hostServicesHealthy.mockReturnValue(
        Effect.succeed({
          healthy: false,
          missing: [{ listening: false, name: "backend", port: 1 }],
        }),
      );
      mocks.claimStackLifecycle.mockReturnValue(Effect.void);
      mocks.createTmuxSession.mockReturnValue(
        Effect.succeed({ _tag: "TmuxStarting", ...tmuxIdentity, profiles: [] }),
      );
      mocks.waitForTmuxLifecycle.mockReturnValue(Effect.succeed(running.lifecycle));

      expect(yield* startStack(runtime, [])).toBe(running);
      expect(mocks.stopStack).toHaveBeenCalledWith(runtime, {
        retainLease: true,
        retainResources: true,
      });
      expect(mocks.startTmuxPane).toHaveBeenCalledOnce();
    }).pipe(Effect.provide(BunContext.layer)),
  );

  it.effect("waits for teardown before reusing the retained infrastructure", () =>
    Effect.gen(function* () {
      const stopping = stackLease({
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
      const running = stackLease({
        _tag: "TmuxRunning",
        ...tmuxIdentity,
        cwd: runtime.cwd,
        pid: 321,
        profiles: [],
        tokenPath: "/tmp/supervisor-token",
      });
      mocks.findStackLease
        .mockReturnValueOnce(Effect.succeed(stopping))
        .mockReturnValue(Effect.succeed(running));
      mocks.requireLease.mockReturnValue(Effect.succeed(running));

      const starting = yield* Effect.fork(startStack(runtime, []));
      yield* Effect.yieldNow();
      yield* TestClock.adjust(Duration.millis(50));
      expect(yield* Fiber.join(starting)).toBe(running);
      expect(mocks.stackIsPrepared).toHaveBeenCalledOnce();
      expect(mocks.upStack).not.toHaveBeenCalled();
      expect(mocks.requireLease).toHaveBeenCalledTimes(2);
    }).pipe(Effect.provide(BunContext.layer)),
  );

  it.effect("waits beyond ten seconds for another provisioning owner", () =>
    Effect.gen(function* () {
      const preparing = stackLease({
        _tag: "Preparing",
        ownerPid: process.pid,
        ownershipToken: "preparing-owner",
        profiles: [],
      });
      const running = stackLease({
        _tag: "TmuxRunning",
        ...tmuxIdentity,
        cwd: runtime.cwd,
        pid: 456,
        profiles: [],
        tokenPath: "/tmp/prepared-token",
      });
      mocks.findStackLease.mockReturnValue(Effect.succeed(preparing));
      mocks.requireLease.mockReturnValue(Effect.succeed(running));

      const starting = yield* Effect.fork(startStack(runtime, []));
      yield* Effect.yieldNow();
      yield* TestClock.adjust(Duration.seconds(11));
      mocks.findStackLease.mockReturnValue(Effect.succeed(running));
      yield* TestClock.adjust(Duration.millis(50));

      expect(yield* Fiber.join(starting)).toBe(running);
      expect(mocks.upStack).not.toHaveBeenCalled();
    }).pipe(Effect.provide(BunContext.layer)),
  );

  it.effect("reclaims a dead provisioning owner", () =>
    Effect.gen(function* () {
      const preparing = stackLease({
        _tag: "Preparing",
        ownerPid: 999_999_999,
        ownershipToken: "dead-preparing-owner",
        profiles: [],
      });
      const prepared = { ...preparing, lifecycle: undefined };
      const running = stackLease({
        _tag: "TmuxRunning",
        ...tmuxIdentity,
        cwd: runtime.cwd,
        pid: 456,
        profiles: [],
        tokenPath: "/tmp/reclaimed-token",
      });
      mocks.findStackLease.mockReturnValue(Effect.succeed(preparing));
      mocks.clearStackLifecycle.mockReturnValue(Effect.void);
      mocks.requireLease
        .mockReturnValueOnce(Effect.succeed(prepared))
        .mockReturnValueOnce(Effect.succeed(running));
      mocks.claimStackLifecycle.mockReturnValue(Effect.void);
      mocks.createTmuxSession.mockReturnValue(
        Effect.succeed({ _tag: "TmuxStarting", ...tmuxIdentity, profiles: [] }),
      );
      mocks.waitForTmuxLifecycle.mockReturnValue(Effect.succeed(running.lifecycle));

      expect(yield* startStack(runtime, [])).toBe(running);
      expect(mocks.clearStackLifecycle).toHaveBeenCalledWith({
        ownershipToken: "dead-preparing-owner",
        stateDirectory: runtime.stateDirectory,
        worktreePath: runtime.cwd,
      });
      expect(mocks.upStack).not.toHaveBeenCalled();
    }).pipe(Effect.provide(BunContext.layer)),
  );

  it.effect("respawns a retained exited pane without reprovisioning", () =>
    Effect.gen(function* () {
      const exited = stackLease({
        _tag: "TmuxExited",
        ...tmuxIdentity,
        exitCode: 1,
        profiles: ["landing"],
      });
      const running = stackLease({
        _tag: "TmuxRunning",
        ...tmuxIdentity,
        cwd: runtime.cwd,
        pid: 456,
        profiles: ["landing"],
        tokenPath: "/tmp/respawned-token",
      });
      mocks.findStackLease.mockReturnValue(Effect.succeed(exited));
      mocks.requireLease
        .mockReturnValueOnce(Effect.succeed(exited))
        .mockReturnValueOnce(Effect.succeed(running));
      mocks.waitForTmuxLifecycle.mockReturnValue(Effect.succeed(running.lifecycle));

      expect(yield* startStack(runtime, ["landing"])).toBe(running);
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
        profiles: ["landing"],
        tokenPath: "/tmp/supervisor-token",
      });
      const resumedRunning = stackLease({
        _tag: "TmuxRunning",
        ...tmuxIdentity,
        cwd: runtime.cwd,
        pid: 654,
        profiles: ["landing"],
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

      expect(yield* startStack(runtime, ["landing"])).toBe(resumedRunning);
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

describe("explicit stack restart", () => {
  it.effect("reclaims worktree application listeners after stopping and before starting", () =>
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
      mocks.requireLease.mockReturnValue(Effect.succeed(lease));
      mocks.updateStackSource.mockReturnValue(Effect.succeed(lease));

      yield* restartStack(runtime, []);

      expect(mocks.reclaimPorts).toHaveBeenCalledWith({
        cwd: runtime.cwd,
        ports: [
          lease.ports.dev.backend,
          lease.ports.dev.worker,
          lease.ports.dev.dashboard,
          sharedPort(lease.ports.dev),
        ],
      });
      expect(mocks.stopStack.mock.invocationCallOrder[0]).toBeLessThan(
        mocks.reclaimPorts.mock.invocationCallOrder[0] ?? 0,
      );
      expect(mocks.reclaimPorts.mock.invocationCallOrder[0]).toBeLessThan(
        mocks.updateStackSource.mock.invocationCallOrder[0] ?? 0,
      );
    }).pipe(Effect.provide(BunContext.layer)),
  );
});
