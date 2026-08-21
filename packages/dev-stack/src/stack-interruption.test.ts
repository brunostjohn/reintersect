import type { StackRuntime } from "#types";
import { BunContext } from "@effect/platform-bun";
import { describe, expect, it } from "@effect/vitest";
import { Deferred, Effect, Fiber } from "effect";
import { vi } from "vitest";
import { createStackLease } from "#identity";
import { upStack } from "#stack";

const registryMocks = vi.hoisted(() => ({
  completeStackPreparation: vi.fn(),
  compose: vi.fn(),
  leaseStack: vi.fn(),
  releaseStack: vi.fn(),
  updateStackSource: vi.fn(),
}));

vi.mock("#registry", () => ({
  completeStackPreparation: registryMocks.completeStackPreparation,
  findStackLease: () => Effect.void,
  leaseStack: registryMocks.leaseStack,
  releaseStack: registryMocks.releaseStack,
  setStackSupervisor: () => Effect.void,
  updateStackSource: registryMocks.updateStackSource,
}));
vi.mock("#source", () => ({
  currentStackSource: () =>
    Effect.succeed({ databaseHash: "database", head: "head", workspaceHash: "workspace" }),
}));
vi.mock("#ownership", () => ({ ownershipToken: () => Effect.succeed("preparing") }));
vi.mock("#registry-lifecycle", () => ({
  claimStackLifecycle: () => Effect.void,
  clearStackLifecycle: () => Effect.void,
}));

vi.mock("#compose", () => ({
  compose: registryMocks.compose,
  registerAliases: () => Effect.void,
  requireLease: () => Effect.die("unused"),
  unregisterAliases: () => Effect.void,
  waitFor: () => Effect.void,
}));

describe("stack provisioning", () => {
  it.effect("releases a new lease when provisioning is interrupted", () =>
    Effect.gen(function* () {
      const runtime = {
        cwd: "/tmp/interrupted-worktree",
        stateDirectory: "/tmp/interrupted-state",
        environment: {},
        pid: process.pid,
      } satisfies StackRuntime;
      const lease = createStackLease({
        createdAt: 1,
        ownerPid: process.pid,
        slot: 0,
        worktreePath: runtime.cwd,
      });
      registryMocks.leaseStack.mockReturnValue(Effect.succeed({ lease, created: true }));
      registryMocks.completeStackPreparation.mockReturnValue(Effect.succeed(lease));
      registryMocks.releaseStack.mockReturnValue(Effect.void);
      registryMocks.updateStackSource.mockReturnValue(Effect.succeed(lease));
      const provisioningStarted = yield* Deferred.make<void>();
      registryMocks.compose.mockImplementation(
        (_runtime: StackRuntime, _lease: unknown, args: ReadonlyArray<string>) =>
          args[0] === "down"
            ? Effect.void
            : Deferred.succeed(provisioningStarted, undefined).pipe(Effect.andThen(Effect.never)),
      );
      const provisioning = yield* upStack(runtime).pipe(Effect.forkDaemon);

      yield* Deferred.await(provisioningStarted);
      yield* Fiber.interrupt(provisioning);

      expect(registryMocks.releaseStack).toHaveBeenCalledWith(runtime.stateDirectory, runtime.cwd);
    }).pipe(Effect.provide(BunContext.layer)),
  );
});
