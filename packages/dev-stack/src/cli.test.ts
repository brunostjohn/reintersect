import type { StackRuntime } from "#types";
import { BunContext } from "@effect/platform-bun";
import { describe, expect, it } from "@effect/vitest";
import { Effect, Exit } from "effect";
import { beforeEach, vi } from "vitest";
import { runStackCli } from "#cli";

const mocks = vi.hoisted(() => ({
  destroyAllStacks: vi.fn(),
  runGarbageCollection: vi.fn(),
  stopStack: vi.fn(),
  syncDatabase: vi.fn(),
}));

vi.mock("#database", () => ({ syncDatabase: mocks.syncDatabase }));
vi.mock("#destroy-all", () => ({ destroyAllStacks: mocks.destroyAllStacks }));
vi.mock("#gc", () => ({ runGarbageCollection: mocks.runGarbageCollection }));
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

beforeEach(() => {
  vi.clearAllMocks();
  mocks.destroyAllStacks.mockReturnValue(Effect.void);
  mocks.runGarbageCollection.mockReturnValue(Effect.void);
  mocks.stopStack.mockReturnValue(Effect.void);
  mocks.syncDatabase.mockReturnValue(Effect.void);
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
