import type { StackRuntime } from "#types";
import { FileSystem } from "@effect/platform";
import { BunContext } from "@effect/platform-bun";
import { describe, expect, it } from "@effect/vitest";
import { Effect } from "effect";
import { beforeEach, vi } from "vitest";
import { createStackLease } from "#identity";
import { downOrphanProject, findOrphanComposeProjects } from "#orphans";
import { StackCommandError } from "#types";

const mocks = vi.hoisted(() => ({
  readCommand: vi.fn(),
  runCommand: vi.fn(),
}));

vi.mock("#process", () => ({
  readCommand: mocks.readCommand,
  runCommand: mocks.runCommand,
}));

const runtime: StackRuntime = {
  cwd: "/tmp/rei-orphans-test",
  environment: {},
  pid: process.pid,
  stateDirectory: "/tmp/rei-orphans-state",
};

const lease = createStackLease({
  createdAt: 1,
  ownerPid: runtime.pid,
  slot: 0,
  worktreePath: "/tmp/rei-active",
});

const commandFailure = new StackCommandError({
  command: "docker",
  exitCode: 1,
  message: "docker unavailable",
});

beforeEach(() => {
  mocks.readCommand.mockReset().mockReturnValue(Effect.succeed("[]"));
  mocks.runCommand.mockReset().mockReturnValue(Effect.void);
});

describe("orphan compose projects", () => {
  it.scoped("lists rei projects whose lease and worktree are both gone", () =>
    Effect.gen(function* () {
      const fileSystem = yield* FileSystem.FileSystem;

      const liveWorktree = yield* fileSystem.makeTempDirectoryScoped();
      mocks.readCommand.mockReturnValue(
        Effect.succeed(
          JSON.stringify([
            { Name: "rei-gone-abc123", ConfigFiles: "/tmp/rei-gone-deleted/compose.yml" },
            { Name: "rei-gone-abc123-e2e", ConfigFiles: "/tmp/rei-gone-deleted/compose.test.yml" },
            { Name: "rei-parked-def456", ConfigFiles: `${liveWorktree}/compose.yml` },
            { Name: "rei-unproven-000000" },
            { Name: lease.projectName, ConfigFiles: "/tmp/rei-gone-deleted/compose.yml" },
            { Name: lease.e2eProjectName, ConfigFiles: "/tmp/rei-gone-deleted/compose.test.yml" },
            { Name: "unrelated-project", ConfigFiles: "/tmp/rei-gone-deleted/compose.yml" },
          ]),
        ),
      );

      const orphans = yield* findOrphanComposeProjects({
        leases: [lease],
        reclaimable: [],
        runtime,
      });

      expect(orphans).toStrictEqual(["rei-gone-abc123", "rei-gone-abc123-e2e"]);
    }).pipe(Effect.provide(BunContext.layer)),
  );

  it.effect("treats an unavailable docker daemon as no orphans", () =>
    Effect.gen(function* () {
      mocks.readCommand.mockReturnValue(Effect.fail(commandFailure));

      const orphans = yield* findOrphanComposeProjects({
        leases: [lease],
        reclaimable: [],
        runtime,
      });

      expect(orphans).toStrictEqual([]);
    }).pipe(Effect.provide(BunContext.layer)),
  );

  it.effect("downs an orphan with the compose file matching its suffix", () =>
    Effect.gen(function* () {
      yield* downOrphanProject(runtime, "rei-gone-abc123-e2e");
      yield* downOrphanProject(runtime, "rei-gone-abc123");

      const downCalls = mocks.runCommand.mock.calls
        .map(([options]) => options.args)
        .filter((args: ReadonlyArray<string>) => args[0] === "compose");
      expect(downCalls[0]).toContain("compose.test.yml");
      expect(downCalls[0]).toContain("rei-gone-abc123-e2e");
      expect(downCalls[1]).toContain("compose.yml");
      expect(downCalls[1]).toContain("rei-gone-abc123");
    }).pipe(Effect.provide(BunContext.layer)),
  );

  it.effect("removes the orphan's portless aliases best-effort", () =>
    Effect.gen(function* () {
      mocks.runCommand.mockImplementation((options: { readonly args: ReadonlyArray<string> }) =>
        options.args.includes("portless") ? Effect.fail(commandFailure) : Effect.void,
      );

      yield* downOrphanProject(runtime, "rei-gone-abc123");

      const aliasCalls = mocks.runCommand.mock.calls
        .map(([options]) => options.args)
        .filter((args: ReadonlyArray<string>) => args.includes("portless"));
      expect(aliasCalls).toStrictEqual([
        ["exec", "portless", "alias", "--remove", "dashboard.gone-abc123.reintersect"],
        ["exec", "portless", "alias", "--remove", "api.gone-abc123.reintersect"],
        ["exec", "portless", "alias", "--remove", "zero.gone-abc123.reintersect"],
        ["exec", "portless", "alias", "--remove", "search.gone-abc123.reintersect"],
        ["exec", "portless", "alias", "--remove", "inspector.gone-abc123.reintersect"],
        ["exec", "portless", "alias", "--remove", "shared.gone-abc123.reintersect"],
      ]);
    }).pipe(Effect.provide(BunContext.layer)),
  );

  it.effect("keeps the worktree's portless aliases when downing only its e2e project", () =>
    Effect.gen(function* () {
      yield* downOrphanProject(runtime, "rei-gone-abc123-e2e");

      const aliasCalls = mocks.runCommand.mock.calls
        .map(([options]) => options.args)
        .filter((args: ReadonlyArray<string>) => args.includes("portless"));
      expect(aliasCalls).toStrictEqual([]);
    }).pipe(Effect.provide(BunContext.layer)),
  );

  it.effect("lists a stranded e2e project whose live lease no longer owns a run", () =>
    Effect.gen(function* () {
      mocks.readCommand.mockReturnValue(
        Effect.succeed(
          JSON.stringify([
            { Name: lease.projectName, ConfigFiles: "/tmp/rei-active/compose.yml" },
            { Name: lease.e2eProjectName, ConfigFiles: "/tmp/rei-active/compose.test.yml" },
          ]),
        ),
      );

      const orphans = yield* findOrphanComposeProjects({
        leases: [lease],
        reclaimable: [lease.e2eProjectName],
        runtime,
      });

      expect(orphans).toStrictEqual([lease.e2eProjectName]);
    }).pipe(Effect.provide(BunContext.layer)),
  );
});
