import { FileSystem } from "@effect/platform";
import { BunContext } from "@effect/platform-bun";
import { describe, expect, it } from "@effect/vitest";
import { Effect, Exit } from "effect";
import { claimE2eLifecycle, releaseE2eLifecycle } from "#e2e-lifecycle";
import { createStackLease } from "#identity";
import { writeRegistry } from "#registry-storage";
import { STACK_REGISTRY_VERSION, type StackRuntime } from "#types";

describe("E2E ownership", () => {
  it.scoped("rejects a concurrent owner before it can touch E2E resources", () =>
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

      const lifecycle = yield* claimE2eLifecycle({
        lease,
        runtime,
        tokenPath: `${stateDirectory}/first.lock`,
      });
      const duplicate = yield* claimE2eLifecycle({
        lease,
        runtime,
        tokenPath: `${stateDirectory}/second.lock`,
      }).pipe(Effect.exit);

      expect(Exit.isFailure(duplicate)).toBe(true);
      yield* releaseE2eLifecycle({ lifecycle, runtime });
      expect(
        yield* claimE2eLifecycle({
          lease,
          runtime,
          tokenPath: `${stateDirectory}/replacement.lock`,
        }),
      ).toMatchObject({ ownerPid: process.pid });
    }).pipe(Effect.provide(BunContext.layer)),
  );

  it.scoped("reclaims ownership from a dead E2E controller", () =>
    Effect.gen(function* () {
      const fileSystem = yield* FileSystem.FileSystem;

      const stateDirectory = yield* fileSystem.makeTempDirectoryScoped();
      const worktreePath = yield* fileSystem.makeTempDirectoryScoped();
      const lease = {
        ...createStackLease({
          createdAt: 1,
          ownerPid: process.pid,
          slot: 0,
          worktreePath,
        }),
        e2eLifecycle: {
          cwd: worktreePath,
          ownerPid: 999_999_999,
          ownershipToken: "dead-owner",
          startedAt: 1,
          tokenPath: `${stateDirectory}/dead.lock`,
        },
      };
      yield* writeRegistry({
        registry: { leases: [lease], version: STACK_REGISTRY_VERSION },
        stateDirectory,
      });
      const runtime = {
        cwd: worktreePath,
        environment: {},
        pid: process.pid,
        stateDirectory,
      } satisfies StackRuntime;

      expect(
        yield* claimE2eLifecycle({
          lease,
          runtime,
          tokenPath: `${stateDirectory}/replacement.lock`,
        }),
      ).toMatchObject({ ownerPid: process.pid });
    }).pipe(Effect.provide(BunContext.layer)),
  );

  it.scoped("rejects ownership while global maintenance is active", () =>
    Effect.gen(function* () {
      const fileSystem = yield* FileSystem.FileSystem;

      const stateDirectory = yield* fileSystem.makeTempDirectoryScoped();
      const worktreePath = yield* fileSystem.makeTempDirectoryScoped();
      const lease = createStackLease({
        createdAt: 1,
        ownerPid: process.pid,
        slot: 0,
        worktreePath,
      });
      yield* writeRegistry({
        registry: {
          leases: [lease],
          maintenance: {
            ownerPid: process.pid,
            ownershipToken: "maintenance-owner",
            startedAt: 1,
          },
          version: STACK_REGISTRY_VERSION,
        },
        stateDirectory,
      });
      const runtime = {
        cwd: worktreePath,
        environment: {},
        pid: process.pid,
        stateDirectory,
      } satisfies StackRuntime;

      const result = yield* claimE2eLifecycle({
        lease,
        runtime,
        tokenPath: `${stateDirectory}/blocked.lock`,
      }).pipe(Effect.exit);

      expect(Exit.isFailure(result)).toBe(true);
    }).pipe(Effect.provide(BunContext.layer)),
  );
});
