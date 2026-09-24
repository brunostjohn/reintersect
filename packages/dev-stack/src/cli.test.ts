import type { StackRuntime } from "#types";
import { BunContext } from "@effect/platform-bun";
import { describe, expect, it } from "@effect/vitest";
import { Effect, Exit } from "effect";
import { beforeEach, vi } from "vitest";
import { runStackCli } from "#cli";
import { createStackLease } from "#identity";

const mocks = vi.hoisted(() => ({
  destroyAllStacks: vi.fn(),
  runGarbageCollection: vi.fn(),
  stopStack: vi.fn(),
  syncDatabase: vi.fn(),
  upStack: vi.fn(),
}));

vi.mock("#database", () => ({ syncDatabase: mocks.syncDatabase }));
vi.mock("#destroy-all", () => ({ destroyAllStacks: mocks.destroyAllStacks }));
vi.mock("#gc", () => ({ runGarbageCollection: mocks.runGarbageCollection }));
vi.mock("#stack", () => ({
  destroyStackResources: vi.fn(),
  downStackResources: vi.fn(),
  stackIsPrepared: vi.fn(),
  upStack: mocks.upStack,
}));
vi.mock("#supervisor", () => ({
  devStack: vi.fn(),
  restartStack: vi.fn(),
  startStack: vi.fn(),
  stopStack: mocks.stopStack,
}));

const runtime = {
  cwd: "/tmp/cli-test",
  environment: {},
  pid: process.pid,
  stateDirectory: "/tmp/cli-test-state",
} satisfies StackRuntime;

const lease = createStackLease({
  createdAt: 1,
  ownerPid: runtime.pid,
  slot: 3,
  worktreePath: runtime.cwd,
});

const SNAPSHOT_VALUE_MESSAGE = "--snapshot requires a snapshot name or directory path";

const configurationFailure = (args: ReadonlyArray<string>) =>
  runStackCli(runtime, args).pipe(
    Effect.catchTag("StackConfigurationError", (error) => Effect.succeed(error.message)),
  );

beforeEach(() => {
  vi.clearAllMocks();
  mocks.destroyAllStacks.mockReturnValue(Effect.void);
  mocks.runGarbageCollection.mockReturnValue(Effect.void);
  mocks.stopStack.mockReturnValue(Effect.void);
  mocks.syncDatabase.mockReturnValue(Effect.void);
  mocks.upStack.mockReturnValue(Effect.succeed({ created: true, lease }));
});

describe("stack CLI", () => {
  it.effect("synchronizes by default and previews with dry-run", () =>
    Effect.gen(function* () {
      yield* runStackCli(runtime, ["sync"]);
      yield* runStackCli(runtime, ["sync", "--dry-run", "--json"]);

      expect(mocks.syncDatabase).toHaveBeenNthCalledWith(1, runtime, {
        dryRun: false,
        json: false,
      });
      expect(mocks.syncDatabase).toHaveBeenNthCalledWith(2, runtime, {
        dryRun: true,
        json: true,
      });
    }).pipe(Effect.provide(BunContext.layer)),
  );

  it.effect("destroys the current stack without a global confirmation flag", () =>
    Effect.gen(function* () {
      yield* runStackCli(runtime, ["destroy"]);

      expect(mocks.stopStack).toHaveBeenCalledWith(runtime);
      expect(mocks.destroyAllStacks).not.toHaveBeenCalled();
    }).pipe(Effect.provide(BunContext.layer)),
  );

  it.effect("destroys every stack by default and previews with dry-run", () =>
    Effect.gen(function* () {
      yield* runStackCli(runtime, ["destroy", "--all"]);
      yield* runStackCli(runtime, ["destroy", "--all", "--dry-run", "--json"]);

      expect(mocks.destroyAllStacks).toHaveBeenNthCalledWith(1, runtime, {
        dryRun: false,
        json: false,
      });
      expect(mocks.destroyAllStacks).toHaveBeenNthCalledWith(2, runtime, {
        dryRun: true,
        json: true,
      });
    }).pipe(Effect.provide(BunContext.layer)),
  );

  it.effect("collects garbage by default and previews with dry-run", () =>
    Effect.gen(function* () {
      yield* runStackCli(runtime, ["gc"]);
      yield* runStackCli(runtime, ["gc", "--dry-run", "--json"]);

      expect(mocks.runGarbageCollection).toHaveBeenNthCalledWith(1, runtime, {
        dryRun: false,
        json: false,
      });
      expect(mocks.runGarbageCollection).toHaveBeenNthCalledWith(2, runtime, {
        dryRun: true,
        json: true,
      });
    }).pipe(Effect.provide(BunContext.layer)),
  );

  it.effect("provisions with the requested snapshot for both up and reset", () =>
    Effect.gen(function* () {
      yield* runStackCli(runtime, ["reset", "--snapshot", "x"]);
      yield* runStackCli(runtime, ["reset", "--snapshot=x"]);
      yield* runStackCli(runtime, ["up", "--snapshot", "x"]);

      expect(mocks.upStack.mock.calls).toStrictEqual([
        [runtime, { recreate: true, snapshot: "x" }],
        [runtime, { recreate: true, snapshot: "x" }],
        [runtime, { snapshot: "x" }],
      ]);
      expect(mocks.stopStack).toHaveBeenCalledTimes(2);
    }).pipe(Effect.provide(BunContext.layer)),
  );

  it.effect("rejects a snapshot flag without a value", () =>
    Effect.gen(function* () {
      const messages = yield* Effect.all([
        configurationFailure(["reset", "--snapshot"]),
        configurationFailure(["up", "--snapshot", "--json"]),
      ]);

      expect(messages).toStrictEqual([SNAPSHOT_VALUE_MESSAGE, SNAPSHOT_VALUE_MESSAGE]);
      expect(mocks.upStack).not.toHaveBeenCalled();
      expect(mocks.stopStack).not.toHaveBeenCalled();
    }).pipe(Effect.provide(BunContext.layer)),
  );

  it.effect("rejects removed command names", () =>
    Effect.gen(function* () {
      const exits = yield* Effect.forEach(["stop", "reconcile-db", "destroy-all"], (command) =>
        runStackCli(runtime, [command]).pipe(Effect.exit),
      );

      expect(exits.every(Exit.isFailure)).toBe(true);
    }).pipe(Effect.provide(BunContext.layer)),
  );

  it.effect("rejects unsupported task options", () =>
    Effect.gen(function* () {
      const exits = yield* Effect.all([
        runStackCli(runtime, ["sync", "--unsupported"]).pipe(Effect.exit),
        runStackCli(runtime, ["destroy", "--dry-run"]).pipe(Effect.exit),
        runStackCli(runtime, ["gc", "--unsupported"]).pipe(Effect.exit),
      ]);

      expect(exits.every(Exit.isFailure)).toBe(true);
      expect(mocks.runGarbageCollection).not.toHaveBeenCalled();
      expect(mocks.syncDatabase).not.toHaveBeenCalled();
      expect(mocks.stopStack).not.toHaveBeenCalled();
    }).pipe(Effect.provide(BunContext.layer)),
  );
});
