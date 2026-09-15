import { FileSystem } from "@effect/platform";
import { BunContext } from "@effect/platform-bun";
import { describe, expect, it } from "@effect/vitest";
import { Effect } from "effect";
import { beforeEach, vi } from "vitest";
import { createStackLease } from "#identity";
import { execInStack } from "#operations";
import { stackSummary } from "#output";
import { findStackLease, leaseStack, listStackLeases } from "#registry";
import { readRegistry, writeRegistry } from "#registry-storage";
import { STACK_REGISTRY_VERSION } from "#types";

const mocks = vi.hoisted(() => ({ runCommand: vi.fn() }));

vi.mock("#process", async (importOriginal) => ({
  ...(await importOriginal<typeof import("#process")>()),
  runCommand: mocks.runCommand,
}));

beforeEach(() => mocks.runCommand.mockReset().mockReturnValue(Effect.void));

const foreignLease = {
  ...createStackLease({ createdAt: 1, ownerPid: 2, slot: 1, worktreePath: "/tmp/foreign-preview" }),
  lifecycle: {
    _tag: "Stopping" as const,
    ownershipToken: "stopping",
    previous: {
      _tag: "Preparing" as const,
      ownershipToken: "foreign",
      ownerPid: 2,
      profiles: ["previews", "connect", "previews"],
      futureField: { retained: true },
    },
  },
};
const localLease = createStackLease({
  createdAt: 1,
  ownerPid: 1,
  slot: 0,
  worktreePath: "/tmp/local-supported",
});

const fixture = Effect.gen(function* () {
  const fs = yield* FileSystem.FileSystem;

  const stateDirectory = yield* fs.makeTempDirectoryScoped();
  const registry = { version: STACK_REGISTRY_VERSION, leases: [localLease, foreignLease] };
  yield* fs.writeFileString(`${stateDirectory}/registry.json`, JSON.stringify(registry));
  return { fs, stateDirectory, registry };
});

describe("stored lifecycle profile compatibility", () => {
  it.scoped("round-trips unfamiliar profile strings and foreign lifecycle fields unchanged", () =>
    Effect.gen(function* () {
      const { fs, stateDirectory, registry } = yield* fixture;
      const decoded = yield* readRegistry(stateDirectory);

      expect(decoded).toEqual(registry);
      yield* writeRegistry({ stateDirectory, registry: decoded });
      expect(JSON.parse(yield* fs.readFileString(`${stateDirectory}/registry.json`))).toEqual(
        registry,
      );
      expect(stackSummary(foreignLease).runtime.profiles).toEqual([
        "connect",
        "previews",
        "previews",
      ]);
    }).pipe(Effect.provide(BunContext.layer)),
  );

  it.scoped(
    "reads and updates the selected supported lease without altering a foreign profile",
    () =>
      Effect.gen(function* () {
        const { stateDirectory } = yield* fixture;

        expect(yield* listStackLeases(stateDirectory)).toEqual([localLease, foreignLease]);
        expect(yield* findStackLease(stateDirectory, localLease.worktreePath)).toEqual(localLease);
        const prepared = yield* leaseStack({
          stateDirectory,
          worktreePath: localLease.worktreePath,
          ownerPid: 3,
          preparationToken: "local-preparation",
        });

        expect(prepared.created).toBe(false);
        expect(prepared.lease.lifecycle?._tag).toBe("Preparing");
        const retained = (yield* readRegistry(stateDirectory)).leases.find(
          ({ worktreePath }) => worktreePath === foreignLease.worktreePath,
        );
        expect(retained).toEqual(foreignLease);
      }).pipe(Effect.provide(BunContext.layer)),
  );

  it.scoped(
    "rejects an unsupported selected lease before executing a command or rewriting it",
    () =>
      Effect.gen(function* () {
        const { fs, stateDirectory } = yield* fixture;
        const path = `${stateDirectory}/registry.json`;
        const before = yield* fs.readFileString(path);
        const runtime = {
          cwd: foreignLease.worktreePath,
          stateDirectory,
          environment: {},
          pid: 3,
        };
        const commandError = yield* execInStack(runtime, ["bun", "fixture.ts"]).pipe(Effect.flip);

        expect(commandError._tag).toBe("StackConfigurationError");
        expect(commandError.message).toContain(foreignLease.worktreePath);
        expect(commandError.message).toContain("previews");
        expect(commandError.message).toContain("checkout that supports those profiles");
        expect(mocks.runCommand).not.toHaveBeenCalled();

        const leaseError = yield* leaseStack({
          stateDirectory,
          worktreePath: foreignLease.worktreePath,
          ownerPid: 3,
          preparationToken: "replacement",
        }).pipe(Effect.flip);

        expect(leaseError._tag).toBe("StackConfigurationError");
        expect(leaseError.message).toContain("profiles unsupported by this checkout");
        expect(yield* fs.readFileString(path)).toBe(before);
      }).pipe(Effect.provide(BunContext.layer)),
  );
});
