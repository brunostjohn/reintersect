import type { StackRuntime } from "#types";
import { FileSystem } from "@effect/platform";
import { BunContext } from "@effect/platform-bun";
import { describe, expect, it } from "@effect/vitest";
import { Effect } from "effect";
import { beforeEach, vi } from "vitest";
import { runGarbageCollection } from "#gc";
import { createStackLease } from "#identity";

const mocks = vi.hoisted(() => ({
  destroyLease: vi.fn(),
  downOrphanProject: vi.fn(),
  findOrphanComposeProjects: vi.fn(),
  listStackLeases: vi.fn(),
  staleLeases: vi.fn(),
}));

vi.mock("#operations", () => ({
  destroyLease: mocks.destroyLease,
  staleLeases: mocks.staleLeases,
}));
vi.mock("#orphans", () => ({
  downOrphanProject: mocks.downOrphanProject,
  findOrphanComposeProjects: mocks.findOrphanComposeProjects,
}));
vi.mock("#registry", () => ({ listStackLeases: mocks.listStackLeases }));

const keptLease = createStackLease({
  createdAt: 1,
  ownerPid: process.pid,
  slot: 0,
  worktreePath: "/tmp/rei-gc-kept",
});

const runtimeFor = (stateDirectory: string): StackRuntime => ({
  cwd: "/tmp/rei-gc-test",
  environment: {},
  pid: process.pid,
  stateDirectory,
});

const seedStateDirectory = Effect.fn("devStack.test.seedStateDirectory")(function* (
  stateDirectory: string,
) {
  const fileSystem = yield* FileSystem.FileSystem;

  yield* fileSystem.writeFileString(`${stateDirectory}/registry.json`, "{}");
  yield* fileSystem.writeFileString(`${stateDirectory}/supervisor-dead-999999999-5.lock`, "");
  yield* fileSystem.writeFileString(`${stateDirectory}/supervisor-live-${process.pid}-5.lock`, "");
  yield* fileSystem.writeFileString(`${stateDirectory}/registry.json.999999999.tmp`, "{}");
  yield* fileSystem.makeDirectory(`${stateDirectory}/registry.lock.stale-999999999-2`);
  yield* fileSystem.writeFileString(`${stateDirectory}/watcher-orphaned.log`, "old output");
  yield* fileSystem.writeFileString(`${stateDirectory}/watcher-${keptLease.slug}.log`, "kept");
});

beforeEach(() => {
  mocks.destroyLease.mockReset().mockReturnValue(Effect.void);
  mocks.downOrphanProject.mockReset().mockReturnValue(Effect.void);
  mocks.findOrphanComposeProjects.mockReset().mockReturnValue(Effect.succeed([]));
  mocks.listStackLeases.mockReset().mockReturnValue(Effect.succeed([keptLease]));
  mocks.staleLeases.mockReset().mockReturnValue(Effect.succeed([]));
});

describe("garbage collection", () => {
  it.scoped("previews litter without removing anything", () =>
    Effect.gen(function* () {
      const fileSystem = yield* FileSystem.FileSystem;

      const stateDirectory = yield* fileSystem.makeTempDirectoryScoped();
      yield* seedStateDirectory(stateDirectory);

      yield* runGarbageCollection(runtimeFor(stateDirectory), { dryRun: true, json: false });

      expect(mocks.destroyLease).not.toHaveBeenCalled();
      expect(mocks.downOrphanProject).not.toHaveBeenCalled();
      expect(yield* fileSystem.exists(`${stateDirectory}/supervisor-dead-999999999-5.lock`)).toBe(
        true,
      );
      expect(yield* fileSystem.exists(`${stateDirectory}/watcher-orphaned.log`)).toBe(true);
    }).pipe(Effect.provide(BunContext.layer)),
  );

  it.scoped("sweeps only dead-owner litter and orphaned watcher logs by default", () =>
    Effect.gen(function* () {
      const fileSystem = yield* FileSystem.FileSystem;

      const stateDirectory = yield* fileSystem.makeTempDirectoryScoped();
      yield* seedStateDirectory(stateDirectory);

      yield* runGarbageCollection(runtimeFor(stateDirectory), { dryRun: false, json: false });

      expect(yield* fileSystem.exists(`${stateDirectory}/supervisor-dead-999999999-5.lock`)).toBe(
        false,
      );
      expect(yield* fileSystem.exists(`${stateDirectory}/registry.json.999999999.tmp`)).toBe(false);
      expect(yield* fileSystem.exists(`${stateDirectory}/registry.lock.stale-999999999-2`)).toBe(
        false,
      );
      expect(yield* fileSystem.exists(`${stateDirectory}/watcher-orphaned.log`)).toBe(false);
      expect(
        yield* fileSystem.exists(`${stateDirectory}/supervisor-live-${process.pid}-5.lock`),
      ).toBe(true);
      expect(yield* fileSystem.exists(`${stateDirectory}/registry.json`)).toBe(true);
      expect(yield* fileSystem.exists(`${stateDirectory}/watcher-${keptLease.slug}.log`)).toBe(
        true,
      );
    }).pipe(Effect.provide(BunContext.layer)),
  );

  it.scoped("destroys every reclaimable lease even when one fails", () =>
    Effect.gen(function* () {
      const fileSystem = yield* FileSystem.FileSystem;

      const stateDirectory = yield* fileSystem.makeTempDirectoryScoped();
      const staleA = createStackLease({
        createdAt: 1,
        ownerPid: 1,
        slot: 1,
        worktreePath: "/tmp/rei-gc-a",
      });
      const staleB = createStackLease({
        createdAt: 1,
        ownerPid: 1,
        slot: 2,
        worktreePath: "/tmp/rei-gc-b",
      });
      mocks.staleLeases.mockReturnValue(Effect.succeed([staleA, staleB]));
      mocks.destroyLease.mockImplementation(
        (_runtime: StackRuntime, lease: { readonly slug: string }) =>
          lease.slug === staleA.slug
            ? Effect.fail({ _tag: "StackConfigurationError", message: "unverified session" })
            : Effect.void,
      );

      const exit = yield* runGarbageCollection(runtimeFor(stateDirectory), {
        dryRun: false,
        json: false,
      }).pipe(Effect.exit);

      expect(exit._tag).toBe("Failure");
      expect(mocks.destroyLease).toHaveBeenCalledTimes(2);
    }).pipe(Effect.provide(BunContext.layer)),
  );

  it.scoped("offers a live lease's e2e project for reclamation when no run owns it", () =>
    Effect.gen(function* () {
      const fileSystem = yield* FileSystem.FileSystem;

      const stateDirectory = yield* fileSystem.makeTempDirectoryScoped();
      const abandoned = {
        ...keptLease,
        e2eLifecycle: {
          cwd: keptLease.worktreePath,
          ownerPid: 999_999_999,
          ownershipToken: "abandoned",
          startedAt: 1,
          tokenPath: `${stateDirectory}/e2e-${keptLease.slug}-999999999-1.lock`,
        },
      };
      mocks.listStackLeases.mockReturnValue(Effect.succeed([abandoned]));

      yield* runGarbageCollection(runtimeFor(stateDirectory), { dryRun: true, json: false });

      expect(mocks.findOrphanComposeProjects).toHaveBeenCalledWith(
        expect.objectContaining({ reclaimable: [keptLease.e2eProjectName] }),
      );
    }).pipe(Effect.provide(BunContext.layer)),
  );

  it.scoped("keeps a live lease's e2e project while a run still owns it", () =>
    Effect.gen(function* () {
      const fileSystem = yield* FileSystem.FileSystem;

      const stateDirectory = yield* fileSystem.makeTempDirectoryScoped();
      const running = {
        ...keptLease,
        e2eLifecycle: {
          cwd: keptLease.worktreePath,
          ownerPid: process.pid,
          ownershipToken: "running",
          startedAt: 1,
          tokenPath: `${stateDirectory}/e2e-${keptLease.slug}-${process.pid}-1.lock`,
        },
      };
      mocks.listStackLeases.mockReturnValue(Effect.succeed([running]));

      yield* runGarbageCollection(runtimeFor(stateDirectory), { dryRun: true, json: false });

      expect(mocks.findOrphanComposeProjects).toHaveBeenCalledWith(
        expect.objectContaining({ reclaimable: [] }),
      );
    }).pipe(Effect.provide(BunContext.layer)),
  );
});
