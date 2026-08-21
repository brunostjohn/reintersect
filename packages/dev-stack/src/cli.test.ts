import type { StackRuntime } from "#types";
import { BunContext } from "@effect/platform-bun";
import { describe, expect, it } from "@effect/vitest";
import { Effect, Exit } from "effect";
import { beforeEach, vi } from "vitest";
import { runStackCli } from "#cli";

const mocks = vi.hoisted(() => ({
  destroyAllStacks: vi.fn(),
  stopStack: vi.fn(),
  syncDatabase: vi.fn(),
}));

vi.mock("#database", () => ({ syncDatabase: mocks.syncDatabase }));
vi.mock("#destroy-all", () => ({ destroyAllStacks: mocks.destroyAllStacks }));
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

  it.effect("previews and applies global destruction explicitly", () =>
    Effect.gen(function* () {
      yield* runStackCli(runtime, ["destroy", "--all"]);
      yield* runStackCli(runtime, ["destroy", "--all", "--apply", "--json"]);

      expect(mocks.destroyAllStacks).toHaveBeenNthCalledWith(1, runtime, {
        apply: false,
        json: false,
      });
      expect(mocks.destroyAllStacks).toHaveBeenNthCalledWith(2, runtime, {
        apply: true,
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

  it.effect("rejects obsolete or misplaced apply flags", () =>
    Effect.gen(function* () {
      const exits = yield* Effect.all([
        runStackCli(runtime, ["sync", "--apply"]).pipe(Effect.exit),
        runStackCli(runtime, ["destroy", "--apply"]).pipe(Effect.exit),
      ]);

      expect(exits.every(Exit.isFailure)).toBe(true);
      expect(mocks.syncDatabase).not.toHaveBeenCalled();
      expect(mocks.stopStack).not.toHaveBeenCalled();
    }).pipe(Effect.provide(BunContext.layer)),
  );
});
