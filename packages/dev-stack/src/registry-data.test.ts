import { FileSystem } from "@effect/platform";
import { BunContext } from "@effect/platform-bun";
import { describe, expect, it } from "@effect/vitest";
import { Effect } from "effect";
import { vi } from "vitest";
import { findStackLease, leaseStack } from "#registry";
import { setStackDataInitialized } from "#registry-data";
import { clearStackLifecycle } from "#registry-lifecycle";
import { readRegistry, writeRegistry } from "#registry-storage";

vi.mock("#ports", () => ({
  busyPorts: () => Effect.succeed([]),
  stackPortList: () => [],
}));

describe("database initialization registry", () => {
  it.scoped("persists completion across recovery and rejects an obsolete owner", () =>
    Effect.gen(function* () {
      const fileSystem = yield* FileSystem.FileSystem;
      const stateDirectory = yield* fileSystem.makeTempDirectoryScoped();
      const cwd = yield* fileSystem.makeTempDirectoryScoped();
      const runtime = { cwd, stateDirectory, environment: {}, pid: process.pid };
      const { lease } = yield* leaseStack({
        ownerPid: process.pid,
        preparationToken: "initial",
        stateDirectory,
        worktreePath: cwd,
      });
      yield* setStackDataInitialized({ runtime, lease, initialized: true });
      yield* clearStackLifecycle({
        ownershipToken: "initial",
        stateDirectory,
        worktreePath: cwd,
      });

      const recovered = yield* leaseStack({
        ownerPid: process.pid,
        preparationToken: "recovery",
        stateDirectory,
        worktreePath: cwd,
      });
      expect(recovered.lease.dataInitialized).toBe(true);
      expect(recovered.lease.preparationIncomplete).toBe(true);
      const rejected = yield* setStackDataInitialized({ runtime, lease, initialized: false }).pipe(
        Effect.exit,
      );
      expect(rejected._tag).toBe("Failure");
      expect((yield* findStackLease(stateDirectory, cwd))?.dataInitialized).toBe(true);

      yield* setStackDataInitialized({ runtime, lease: recovered.lease, initialized: false });
      expect((yield* findStackLease(stateDirectory, cwd))?.dataInitialized).toBe(false);
    }).pipe(Effect.provide(BunContext.layer)),
  );

  for (const preparationIncomplete of [false, true]) {
    it.scoped(
      `adopts an older registry only when preparation completed: ${preparationIncomplete}`,
      () =>
        Effect.gen(function* () {
          const fileSystem = yield* FileSystem.FileSystem;
          const stateDirectory = yield* fileSystem.makeTempDirectoryScoped();
          const worktreePath = yield* fileSystem.makeTempDirectoryScoped();
          const { lease } = yield* leaseStack({
            ownerPid: process.pid,
            stateDirectory,
            worktreePath,
          });
          const registry = yield* readRegistry(stateDirectory);
          yield* writeRegistry({
            stateDirectory,
            registry: { ...registry, leases: [{ ...lease, preparationIncomplete }] },
          });

          const recovered = yield* leaseStack({
            ownerPid: process.pid,
            preparationToken: "recovery",
            stateDirectory,
            worktreePath,
          });

          expect(recovered.lease.dataInitialized).toBe(!preparationIncomplete);
        }).pipe(Effect.provide(BunContext.layer)),
    );
  }
});
