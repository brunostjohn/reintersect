import { FileSystem } from "@effect/platform";
import { BunContext } from "@effect/platform-bun";
import { describe, expect, it } from "@effect/vitest";
import { Effect } from "effect";
import { beforeEach, vi } from "vitest";
import { destroyAllStacks } from "#destroy-all";
import { createStackLease } from "#identity";
import { listStackLeases, releaseStack } from "#registry";
import { writeRegistry } from "#registry-storage";
import { STACK_REGISTRY_VERSION, type StackRuntime } from "#types";

const mocks = vi.hoisted(() => ({
  destroyLease: vi.fn(),
  runGarbageCollection: vi.fn(),
  stopStack: vi.fn(),
}));

vi.mock("#gc", () => ({ runGarbageCollection: mocks.runGarbageCollection }));
vi.mock("#operations", () => ({ destroyLease: mocks.destroyLease }));
vi.mock("#stop-supervisor", () => ({ stopStack: mocks.stopStack }));

beforeEach(() => {
  vi.clearAllMocks();
  mocks.destroyLease.mockReturnValue(Effect.void);
  mocks.runGarbageCollection.mockReturnValue(Effect.void);
  vi.spyOn(console, "log").mockImplementation(() => undefined);
});

describe("destroy --all", () => {
  it.scoped("previews with dry-run and otherwise destroys every registered stack", () =>
    Effect.gen(function* () {
      const fileSystem = yield* FileSystem.FileSystem;

      const stateDirectory = yield* fileSystem.makeTempDirectoryScoped();
      const worktreePath = yield* fileSystem.makeTempDirectoryScoped();
      const runtime = {
        cwd: worktreePath,
        environment: {},
        pid: process.pid,
        stateDirectory,
      } satisfies StackRuntime;
      const lease = createStackLease({
        createdAt: 1,
        ownerPid: process.pid,
        slot: 0,
        worktreePath,
      });
      yield* writeRegistry({
        registry: { leases: [lease], version: STACK_REGISTRY_VERSION },
        stateDirectory,
      });
      yield* fileSystem.writeFileString(`${stateDirectory}/registry.old-backup`, "old");
      mocks.stopStack.mockImplementation((targetRuntime: StackRuntime) =>
        releaseStack(targetRuntime.stateDirectory, targetRuntime.cwd),
      );

      yield* destroyAllStacks(runtime, { dryRun: true, json: false });
      expect((yield* listStackLeases(stateDirectory)).length).toBe(1);
      expect(yield* fileSystem.exists(`${stateDirectory}/registry.old-backup`)).toBe(true);

      yield* destroyAllStacks(runtime, { dryRun: false, json: false });
      expect(yield* listStackLeases(stateDirectory)).toStrictEqual([]);
      expect(yield* fileSystem.exists(`${stateDirectory}/registry.old-backup`)).toBe(false);
      expect(mocks.stopStack).toHaveBeenCalledOnce();
      expect(mocks.runGarbageCollection).toHaveBeenCalledOnce();
    }).pipe(Effect.provide(BunContext.layer)),
  );
});
