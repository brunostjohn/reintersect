import { FileSystem } from "@effect/platform";
import { BunContext } from "@effect/platform-bun";
import { describe, expect, it } from "@effect/vitest";
import { Effect, Exit } from "effect";
import { vi } from "vitest";
import { leaseStack } from "#registry";
import {
  claimStackLifecycle,
  claimStackTeardown,
  clearStackLifecycle,
  replaceStackLifecycle,
  restoreStackLifecycle,
} from "#registry-lifecycle";

vi.mock("#ports", () => ({
  busyPorts: () => Effect.succeed([]),
  stackPortList: () => [],
}));

describe("stack lifecycle registry", () => {
  it.scoped("claims, replaces, and clears only through the ownership token", () =>
    Effect.gen(function* () {
      const fileSystem = yield* FileSystem.FileSystem;
      const stateDirectory = yield* fileSystem.makeTempDirectoryScoped();
      const worktreePath = yield* fileSystem.makeTempDirectoryScoped();
      yield* leaseStack({ ownerPid: process.pid, stateDirectory, worktreePath });

      const claimed = yield* claimStackLifecycle({
        lifecycle: {
          _tag: "TmuxClaimed",
          ownerPid: process.pid,
          ownershipToken: "owner-a",
          profiles: ["mcp"],
          sessionName: "rei-test",
          windowName: "dev",
        },
        stateDirectory,
        worktreePath,
      });
      expect(claimed.lifecycle?._tag).toBe("TmuxClaimed");

      const duplicate = yield* claimStackLifecycle({
        lifecycle: {
          _tag: "Foreground",
          cwd: worktreePath,
          ownershipToken: "owner-b",
          pid: process.pid,
          profiles: [],
          tokenPath: `${stateDirectory}/token-b`,
        },
        stateDirectory,
        worktreePath,
      }).pipe(Effect.exit);
      expect(Exit.isFailure(duplicate)).toBe(true);

      const wrongOwner = yield* replaceStackLifecycle({
        lifecycle: {
          _tag: "TmuxClaimed",
          ownerPid: process.pid,
          ownershipToken: "owner-b",
          profiles: [],
          sessionName: "rei-test",
          windowName: "dev",
        },
        ownershipToken: "owner-b",
        stateDirectory,
        worktreePath,
      }).pipe(Effect.exit);
      expect(Exit.isFailure(wrongOwner)).toBe(true);

      yield* clearStackLifecycle({
        ownershipToken: "owner-a",
        stateDirectory,
        worktreePath,
      });
      const reclaimed = yield* claimStackLifecycle({
        lifecycle: {
          _tag: "Foreground",
          cwd: worktreePath,
          ownershipToken: "owner-b",
          pid: process.pid,
          profiles: [],
          tokenPath: `${stateDirectory}/token-b`,
        },
        stateDirectory,
        worktreePath,
      });
      expect(reclaimed.lifecycle?._tag).toBe("Foreground");
    }).pipe(Effect.provide(BunContext.layer)),
  );

  it.scoped("blocks supervisor updates while teardown owns the lease", () =>
    Effect.gen(function* () {
      const fileSystem = yield* FileSystem.FileSystem;
      const stateDirectory = yield* fileSystem.makeTempDirectoryScoped();
      const worktreePath = yield* fileSystem.makeTempDirectoryScoped();
      yield* leaseStack({ ownerPid: process.pid, stateDirectory, worktreePath });
      const lifecycle = {
        _tag: "Foreground" as const,
        cwd: worktreePath,
        ownershipToken: "supervisor",
        pid: process.pid,
        profiles: [],
        tokenPath: `${stateDirectory}/token`,
      };
      yield* claimStackLifecycle({ lifecycle, stateDirectory, worktreePath });
      yield* claimStackTeardown({
        ownershipToken: "teardown",
        stateDirectory,
        worktreePath,
      });

      const staleFinalizer = yield* clearStackLifecycle({
        ownershipToken: "supervisor",
        stateDirectory,
        worktreePath,
      });
      expect(staleFinalizer).toBeUndefined();
      const duplicateTeardown = yield* claimStackTeardown({
        ownershipToken: "other",
        stateDirectory,
        worktreePath,
      }).pipe(Effect.exit);
      expect(Exit.isFailure(duplicateTeardown)).toBe(true);

      yield* restoreStackLifecycle({
        lifecycle,
        ownershipToken: "teardown",
        stateDirectory,
        worktreePath,
      });
      const restored = yield* claimStackTeardown({
        ownershipToken: "second-teardown",
        stateDirectory,
        worktreePath,
      });
      expect(restored?.lifecycle?._tag).toBe("Foreground");
    }).pipe(Effect.provide(BunContext.layer)),
  );
});
