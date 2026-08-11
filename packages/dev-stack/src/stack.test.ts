import { FileSystem } from "@effect/platform";
import { BunContext } from "@effect/platform-bun";
import { describe, expect, it } from "@effect/vitest";
import { Effect } from "effect";
import { createStackLease } from "#identity";
import { staleLeases } from "#operations";

describe("stale leases", () => {
  it.scoped("requires both a missing worktree and a dead owning process", () =>
    Effect.gen(function* () {
      const fileSystem = yield* FileSystem.FileSystem;
      const existingWorktree = yield* fileSystem.makeTempDirectoryScoped();
      const existing = createStackLease({
        createdAt: 1,
        ownerPid: 999_999_999,
        slot: 0,
        worktreePath: existingWorktree,
      });
      const liveOwner = createStackLease({
        createdAt: 1,
        ownerPid: process.pid,
        slot: 1,
        worktreePath: `${existingWorktree}/missing-live`,
      });
      const stale = createStackLease({
        createdAt: 1,
        ownerPid: 999_999_999,
        slot: 2,
        worktreePath: `${existingWorktree}/missing-dead`,
      });

      expect(yield* staleLeases([existing, liveOwner, stale])).toStrictEqual([stale]);
    }).pipe(Effect.provide(BunContext.layer)),
  );
});
