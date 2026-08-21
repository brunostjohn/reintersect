import type { StackRuntime } from "#types";
import { FileSystem } from "@effect/platform";
import { BunContext } from "@effect/platform-bun";
import { describe, expect, it } from "@effect/vitest";
import { Effect, Exit } from "effect";
import { claimMaintenance, releaseMaintenance } from "#maintenance";
import { leaseStack } from "#registry";
import { readRegistry } from "#registry-storage";

describe("global stack maintenance", () => {
  it.scoped("blocks new leases until maintenance releases ownership", () =>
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
      const maintenance = yield* claimMaintenance(runtime);
      const blocked = yield* leaseStack({
        ownerPid: process.pid,
        stateDirectory,
        worktreePath,
      }).pipe(Effect.exit);

      expect(Exit.isFailure(blocked)).toBe(true);
      yield* releaseMaintenance({ maintenance, runtime });
      expect((yield* readRegistry(stateDirectory)).maintenance).toBeUndefined();
    }).pipe(Effect.provide(BunContext.layer)),
  );
});
