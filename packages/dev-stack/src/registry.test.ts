import { fileURLToPath } from "node:url";
import { Command, FileSystem } from "@effect/platform";
import { BunContext } from "@effect/platform-bun";
import { describe, expect, it } from "@effect/vitest";
import { Chunk, Effect, Stream } from "effect";
import { beforeEach, vi } from "vitest";
import { leaseStack, listStackLeases, releaseStack } from "#registry";

const portMocks = vi.hoisted(() => ({ busyPorts: vi.fn() }));

vi.mock("#ports", async (importOriginal) => ({
  ...(await importOriginal<typeof import("#ports")>()),
  busyPorts: portMocks.busyPorts,
}));

beforeEach(() => {
  portMocks.busyPorts.mockReset().mockReturnValue(Effect.succeed([]));
});

interface RunRegistryFixtureOptions {
  readonly stateDirectory: string;
  readonly worktreePath: string;
}

const runRegistryFixture = Effect.fn("devStack.test.runRegistryFixture")(function* ({
  stateDirectory,
  worktreePath,
}: RunRegistryFixtureOptions) {
  const child = yield* Command.start(
    Command.make(
      "bun",
      fileURLToPath(new URL("registry-process-fixture.ts", import.meta.url)),
    ).pipe(
      Command.workingDirectory(process.cwd()),
      Command.env({
        STACK_REGISTRY_PROCESS_STATE: stateDirectory,
        STACK_REGISTRY_PROCESS_WORKTREE: worktreePath,
      }),
      Command.stdout("pipe"),
      Command.stderr("pipe"),
    ),
  );

  return yield* Effect.all(
    {
      exitCode: child.exitCode.pipe(Effect.map(Number)),
      stderr: child.stderr.pipe(Stream.decodeText(), Stream.runCollect, Effect.map(Chunk.join(""))),
      stdout: child.stdout.pipe(Stream.decodeText(), Stream.runCollect, Effect.map(Chunk.join(""))),
    },
    { concurrency: "unbounded" },
  );
});

describe("stack registry", () => {
  it.effect("atomically leases distinct slots and reuses released slots", () =>
    Effect.gen(function* () {
      const fileSystem = yield* FileSystem.FileSystem;
      const stateDirectory = yield* fileSystem.makeTempDirectory();
      const worktreeRoot = yield* fileSystem.makeTempDirectory();

      return yield* Effect.gen(function* () {
        const worktreePaths = Array.from(
          { length: 8 },
          (_, index) => `${worktreeRoot}/worktree-${index}`,
        );
        yield* Effect.forEach(
          worktreePaths,
          (worktreePath) => fileSystem.makeDirectory(worktreePath),
          { discard: true },
        );

        const results = yield* Effect.all(
          worktreePaths.map((worktreePath, index) =>
            leaseStack({
              ownerPid: 1000 + index,
              stateDirectory,
              worktreePath,
            }),
          ),
          { concurrency: "unbounded" },
        );

        expect(new Set(results.map(({ lease }) => lease.slot)).size).toBe(8);
        expect((yield* listStackLeases(stateDirectory)).length).toBe(8);

        yield* releaseStack(stateDirectory, worktreePaths[3]);
        const replacementPath = `${worktreeRoot}/replacement`;
        yield* fileSystem.makeDirectory(replacementPath);
        const replacement = yield* leaseStack({
          ownerPid: 2000,
          stateDirectory,
          worktreePath: replacementPath,
        });

        expect(replacement.lease.slot).toBe(3);
      }).pipe(
        Effect.ensuring(
          Effect.all(
            [stateDirectory, worktreeRoot].map((path) =>
              fileSystem.remove(path, { force: true, recursive: true }),
            ),
            { discard: true },
          ).pipe(Effect.ignore),
        ),
      );
    }).pipe(Effect.provide(BunContext.layer)),
  );

  it.scoped("skips slots whose ports are held elsewhere", () =>
    Effect.gen(function* () {
      const fileSystem = yield* FileSystem.FileSystem;
      const stateDirectory = yield* fileSystem.makeTempDirectoryScoped();
      const worktreePath = yield* fileSystem.makeTempDirectoryScoped();
      portMocks.busyPorts.mockImplementation((ports: ReadonlyArray<number>) =>
        Effect.succeed(ports.includes(20_010) ? [20_010] : []),
      );

      const { lease } = yield* leaseStack({ ownerPid: 1, stateDirectory, worktreePath });

      expect(lease.slot).toBe(1);
    }).pipe(Effect.provide(BunContext.layer)),
  );

  it.scoped("fails with the blocking ports when every slot is busy", () =>
    Effect.gen(function* () {
      const fileSystem = yield* FileSystem.FileSystem;
      const stateDirectory = yield* fileSystem.makeTempDirectoryScoped();
      const worktreePath = yield* fileSystem.makeTempDirectoryScoped();
      portMocks.busyPorts.mockImplementation((ports: ReadonlyArray<number>) =>
        Effect.succeed([ports[0]]),
      );

      const error = yield* leaseStack({ ownerPid: 1, stateDirectory, worktreePath }).pipe(
        Effect.flip,
      );

      expect(error.message).toContain("No stack slot with free ports");
      expect(error.message).toContain("slot 0 blocked by ports 20000");
    }).pipe(Effect.provide(BunContext.layer)),
  );

  it.scoped(
    "serializes stale-lock recovery across Bun processes",
    () =>
      Effect.gen(function* () {
        const fileSystem = yield* FileSystem.FileSystem;
        const stateDirectory = yield* fileSystem.makeTempDirectoryScoped();
        const worktreeRoot = yield* fileSystem.makeTempDirectoryScoped();
        const lockPath = `${stateDirectory}/registry.lock`;
        const worktreePaths = [`${worktreeRoot}/first`, `${worktreeRoot}/second`];
        yield* fileSystem.makeDirectory(lockPath);
        yield* fileSystem.makeDirectory(`${lockPath}/recovery-winner`);
        yield* fileSystem.makeDirectory(`${lockPath}/recovery-winner/owner-999999999`);
        yield* Effect.forEach(worktreePaths, (path) => fileSystem.makeDirectory(path), {
          discard: true,
        });
        const touchExit = yield* Command.exitCode(
          Command.make("/usr/bin/touch", "-t", "200001010000", lockPath),
        );
        expect(Number(touchExit)).toBe(0);

        const results = yield* Effect.all(
          worktreePaths.map((worktreePath) => runRegistryFixture({ stateDirectory, worktreePath })),
          { concurrency: "unbounded" },
        );

        expect(results).toStrictEqual([
          { exitCode: 0, stderr: "", stdout: "" },
          { exitCode: 0, stderr: "", stdout: "" },
        ]);
        const fixtureResults = yield* fileSystem.readFileString(
          `${stateDirectory}/fixture-results.txt`,
        );
        expect(new Set(fixtureResults.trim().split("\n"))).toStrictEqual(new Set(worktreePaths));
      }).pipe(Effect.provide(BunContext.layer)),
    20_000,
  );
});
