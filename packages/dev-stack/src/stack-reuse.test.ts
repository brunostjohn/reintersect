import type { StackRuntime } from "#types";
import { BunContext } from "@effect/platform-bun";
import { describe, expect, it } from "@effect/vitest";
import { Effect } from "effect";
import { beforeEach, vi } from "vitest";
import { createStackLease } from "#identity";
import { downStackResources, stackIsPrepared, upStack } from "#stack";
import { StackCommandError, StackPortUnavailableError } from "#types";

const mocks = vi.hoisted(() => ({
  claimStackLifecycle: vi.fn(),
  clearStackLifecycle: vi.fn(),
  completeStackPreparation: vi.fn(),
  compose: vi.fn(),
  leaseStack: vi.fn(),
  readCompose: vi.fn(),
  registerAliases: vi.fn(),
  releaseStack: vi.fn(),
  runCommand: vi.fn(),
  setStackDataInitialized: vi.fn(),
  unregisterAliases: vi.fn(),
  updateStackSource: vi.fn(),
  validatePorts: vi.fn(),
  waitFor: vi.fn(),
}));

vi.mock("#compose", () => ({
  compose: mocks.compose,
  readCompose: mocks.readCompose,
  registerAliases: mocks.registerAliases,
  unregisterAliases: mocks.unregisterAliases,
  waitFor: mocks.waitFor,
}));
vi.mock("#ports", () => ({ validatePorts: mocks.validatePorts }));
vi.mock("#ownership", () => ({ ownershipToken: () => Effect.succeed("preparing") }));
vi.mock("#process", () => ({ runCommand: mocks.runCommand }));
vi.mock("#registry", () => ({
  completeStackPreparation: (options: unknown) =>
    Effect.suspend(() => mocks.completeStackPreparation(options)),
  leaseStack: mocks.leaseStack,
  releaseStack: mocks.releaseStack,
  updateStackSource: mocks.updateStackSource,
}));
vi.mock("#registry-data", () => ({ setStackDataInitialized: mocks.setStackDataInitialized }));
vi.mock("#registry-lifecycle", () => ({
  claimStackLifecycle: mocks.claimStackLifecycle,
  clearStackLifecycle: mocks.clearStackLifecycle,
}));
vi.mock("#source", () => ({
  currentStackSource: () =>
    Effect.succeed({ databaseHash: "database", head: "head", workspaceHash: "workspace" }),
}));

const runtime: StackRuntime = {
  cwd: "/tmp/rei-stack-reuse",
  environment: {},
  pid: 42,
  stateDirectory: "/tmp/rei-stack-reuse-state",
};

const lease = {
  ...createStackLease({
    createdAt: 1,
    ownerPid: runtime.pid,
    slot: 2,
    worktreePath: runtime.cwd,
  }),
  dataInitialized: true,
};

const composeFailure = (args: ReadonlyArray<string>) =>
  new StackCommandError({
    command: `docker compose ${args.join(" ")}`,
    exitCode: 1,
    message: "compose unavailable",
  });

beforeEach(() => {
  vi.clearAllMocks();
  mocks.claimStackLifecycle.mockReturnValue(Effect.succeed(lease));
  mocks.clearStackLifecycle.mockReturnValue(Effect.void);
  mocks.completeStackPreparation.mockReturnValue(Effect.succeed(lease));
  mocks.compose.mockReturnValue(Effect.void);
  mocks.leaseStack.mockReturnValue(Effect.succeed({ created: false, lease }));
  mocks.readCompose.mockImplementation(
    (_runtime: StackRuntime, _lease: unknown, args: ReadonlyArray<string>) =>
      Effect.succeed(
        args[0] === "exec" ? "t\n" : "meilisearch\npostgres\nredis\ntoxiproxy\nzero-cache",
      ),
  );
  mocks.registerAliases.mockReturnValue(Effect.void);
  mocks.releaseStack.mockReturnValue(Effect.void);
  mocks.runCommand.mockReturnValue(Effect.void);
  mocks.setStackDataInitialized.mockReturnValue(Effect.void);
  mocks.unregisterAliases.mockReturnValue(Effect.void);
  mocks.updateStackSource.mockReturnValue(Effect.succeed(lease));
  mocks.validatePorts.mockReturnValue(Effect.void);
  mocks.waitFor.mockReturnValue(Effect.void);
});

describe("stack reuse validation", () => {
  it.effect("treats an interrupted preparation as incomplete even when services remain", () =>
    Effect.gen(function* () {
      expect(yield* stackIsPrepared(runtime, { ...lease, preparationIncomplete: true })).toBe(
        false,
      );
      expect(mocks.readCompose).not.toHaveBeenCalled();
    }).pipe(Effect.provide(BunContext.layer)),
  );

  it.effect("recovers an incomplete existing stack without reseeding its database", () =>
    Effect.gen(function* () {
      mocks.leaseStack.mockReturnValue(
        Effect.succeed({ created: false, lease: { ...lease, preparationIncomplete: true } }),
      );
      mocks.readCompose.mockImplementation(
        (_runtime: StackRuntime, _lease: unknown, args: ReadonlyArray<string>) =>
          Effect.succeed(args[0] === "exec" ? "t\n" : "postgres\nredis\nmeilisearch"),
      );

      yield* upStack(runtime);

      expect(mocks.runCommand.mock.calls.map(([options]) => options.args.join(" "))).toStrictEqual([
        "exec turbo run db:generate --filter @reintersect/database",
        "--filter @reintersect/database db:extensions",
        "--filter @reintersect/database exec prisma db push --accept-data-loss",
        "--filter @reintersect/database db:objects:apply",
        "--filter @reintersect/backend meili:setup",
      ]);
      expect(mocks.completeStackPreparation).toHaveBeenCalledOnce();
      expect(mocks.registerAliases).toHaveBeenCalledOnce();
    }).pipe(Effect.provide(BunContext.layer)),
  );

  it.effect("seeds an empty dev database when an existing lease was allocated by E2E", () =>
    Effect.gen(function* () {
      mocks.readCompose.mockReturnValue(Effect.succeed("f\n"));

      yield* upStack(runtime);

      expect(mocks.runCommand).toHaveBeenCalledWith(
        expect.objectContaining({
          args: ["--filter", "@reintersect/database", "exec", "prisma", "db", "seed"],
        }),
      );
    }).pipe(Effect.provide(BunContext.layer)),
  );

  it.effect("does not mark a database with interrupted initialization as ready", () =>
    Effect.gen(function* () {
      mocks.leaseStack.mockReturnValue(
        Effect.succeed({ created: false, lease: { ...lease, dataInitialized: false } }),
      );

      const error = yield* upStack(runtime).pipe(Effect.flip);

      expect(error.message).toContain("Database initialization did not complete");
      expect(mocks.runCommand).not.toHaveBeenCalled();
      expect(mocks.completeStackPreparation).not.toHaveBeenCalled();
      expect(mocks.setStackDataInitialized).not.toHaveBeenCalled();
    }).pipe(Effect.provide(BunContext.layer)),
  );

  it.effect("invalidates a stale completion marker before trying to seed an empty database", () =>
    Effect.gen(function* () {
      mocks.readCompose.mockReturnValue(Effect.succeed("f"));
      mocks.runCommand.mockImplementation(({ args }) =>
        args.includes("seed") ? Effect.fail(composeFailure(args)) : Effect.void,
      );

      const exit = yield* upStack(runtime).pipe(Effect.exit);

      expect(exit._tag).toBe("Failure");
      expect(mocks.setStackDataInitialized).toHaveBeenCalledExactlyOnceWith({
        runtime,
        lease,
        initialized: false,
      });
      expect(mocks.setStackDataInitialized.mock.invocationCallOrder[0]).toBeLessThan(
        mocks.runCommand.mock.invocationCallOrder[0] ?? 0,
      );
      expect(mocks.completeStackPreparation).not.toHaveBeenCalled();
    }).pipe(Effect.provide(BunContext.layer)),
  );

  for (const output of ["", "unexpected"]) {
    it.effect(`rejects invalid probe output: ${JSON.stringify(output)}`, () =>
      Effect.gen(function* () {
        mocks.readCompose.mockReturnValue(Effect.succeed(output));

        const error = yield* upStack(runtime).pipe(Effect.flip);

        expect(error.message).toContain("probe returned an invalid result");
        expect(mocks.runCommand).not.toHaveBeenCalled();
        expect(mocks.completeStackPreparation).not.toHaveBeenCalled();
      }).pipe(Effect.provide(BunContext.layer)),
    );
  }

  it.effect("stops before schema changes when the database probe fails", () =>
    Effect.gen(function* () {
      mocks.readCompose.mockImplementation(
        (_runtime: StackRuntime, _lease: unknown, args: ReadonlyArray<string>) =>
          args[0] === "exec"
            ? Effect.fail(composeFailure(args))
            : Effect.succeed("postgres\nredis\nmeilisearch"),
      );

      const exit = yield* upStack(runtime).pipe(Effect.exit);

      expect(exit._tag).toBe("Failure");
      expect(mocks.runCommand).not.toHaveBeenCalled();
      expect(mocks.completeStackPreparation).not.toHaveBeenCalled();
    }).pipe(Effect.provide(BunContext.layer)),
  );

  it.effect("refuses database drift before provisioning reused infrastructure", () =>
    Effect.gen(function* () {
      const drifted = {
        ...lease,
        source: { databaseHash: "old", head: "head", workspaceHash: "workspace" },
      };
      mocks.leaseStack.mockReturnValue(Effect.succeed({ created: false, lease: drifted }));

      const exit = yield* upStack(runtime).pipe(Effect.exit);

      expect(exit._tag).toBe("Failure");
      expect(mocks.compose).not.toHaveBeenCalled();
      expect(mocks.runCommand).not.toHaveBeenCalled();
    }).pipe(Effect.provide(BunContext.layer)),
  );

  it.effect("accepts database drift when the caller recreates the stack", () =>
    Effect.gen(function* () {
      const drifted = {
        ...lease,
        source: { databaseHash: "old", head: "head", workspaceHash: "workspace" },
      };
      mocks.leaseStack.mockReturnValue(Effect.succeed({ created: false, lease: drifted }));

      mocks.readCompose.mockReturnValue(Effect.succeed("f\n"));

      yield* upStack(runtime, { recreate: true });

      expect(mocks.runCommand).toHaveBeenCalledWith(
        expect.objectContaining({
          args: ["--filter", "@reintersect/database", "exec", "prisma", "db", "seed"],
        }),
      );
      expect(mocks.compose).toHaveBeenCalled();
    }).pipe(Effect.provide(BunContext.layer)),
  );

  it.effect("skips port probing when every published service is running", () =>
    Effect.gen(function* () {
      yield* upStack(runtime);

      expect(mocks.validatePorts).not.toHaveBeenCalled();
    }).pipe(Effect.provide(BunContext.layer)),
  );

  it.effect("validates only the ports of services that are not running", () =>
    Effect.gen(function* () {
      mocks.readCompose.mockImplementation(
        (_runtime: StackRuntime, _lease: unknown, args: ReadonlyArray<string>) =>
          Effect.succeed(args[0] === "exec" ? "t" : "meilisearch\npostgres\nredis"),
      );

      yield* upStack(runtime);

      expect(mocks.validatePorts).toHaveBeenCalledWith([
        lease.ports.dev.postgres,
        lease.ports.dev.redis,
        lease.ports.dev.meilisearch,
        lease.ports.dev.toxiproxy,
        lease.ports.dev.zero,
      ]);
    }).pipe(Effect.provide(BunContext.layer)),
  );

  it.effect("fails reuse and keeps the lease when the ports are squatted", () =>
    Effect.gen(function* () {
      mocks.readCompose.mockReturnValue(Effect.succeed(""));
      mocks.validatePorts.mockReturnValue(
        Effect.fail(
          new StackPortUnavailableError({
            port: lease.ports.dev.postgres,
            message: `Ports unavailable: ${lease.ports.dev.postgres}`,
          }),
        ),
      );

      const error = yield* upStack(runtime).pipe(Effect.flip);

      expect(error.message).toContain(`Cannot reuse stack ${lease.slug}`);
      expect(mocks.releaseStack).not.toHaveBeenCalled();
    }).pipe(Effect.provide(BunContext.layer)),
  );
});

describe("stack creation cleanup", () => {
  it.effect("accepts local schema data loss with Prisma consent while preparing a new stack", () =>
    Effect.gen(function* () {
      mocks.leaseStack.mockReturnValue(Effect.succeed({ created: true, lease }));

      yield* upStack(runtime);

      expect(mocks.runCommand).toHaveBeenNthCalledWith(3, {
        command: "pnpm",
        args: [
          "--filter",
          "@reintersect/database",
          "exec",
          "prisma",
          "db",
          "push",
          "--accept-data-loss",
        ],
        cwd: runtime.cwd,
        environment: expect.objectContaining({
          PRISMA_USER_CONSENT_FOR_DANGEROUS_AI_ACTION:
            "The repository owner authorised destructive Prisma operations against worktree-local dev-stack databases, which are disposable by design.",
        }),
      });
    }).pipe(Effect.provide(BunContext.layer)),
  );

  it.effect("keeps the lease when teardown cannot remove the containers", () =>
    Effect.gen(function* () {
      mocks.leaseStack.mockReturnValue(Effect.succeed({ created: true, lease }));
      mocks.compose.mockImplementation(
        (_runtime: StackRuntime, _lease: unknown, args: ReadonlyArray<string>) =>
          Effect.fail(composeFailure(args)),
      );

      const exit = yield* upStack(runtime).pipe(Effect.exit);

      expect(exit._tag).toBe("Failure");
      expect(mocks.releaseStack).not.toHaveBeenCalled();
    }).pipe(Effect.provide(BunContext.layer)),
  );

  it.effect("releases the lease when teardown succeeds", () =>
    Effect.gen(function* () {
      mocks.leaseStack.mockReturnValue(Effect.succeed({ created: true, lease }));
      mocks.compose.mockImplementation(
        (_runtime: StackRuntime, _lease: unknown, args: ReadonlyArray<string>) =>
          args[0] === "down" ? Effect.void : Effect.fail(composeFailure(args)),
      );

      const exit = yield* upStack(runtime).pipe(Effect.exit);

      expect(exit._tag).toBe("Failure");
      expect(mocks.releaseStack).toHaveBeenCalledWith(runtime.stateDirectory, runtime.cwd);
    }).pipe(Effect.provide(BunContext.layer)),
  );
});

describe("snapshot provisioning", () => {
  it.effect("restores the archive, reattaches model auth, and rebuilds the search indexes", () =>
    Effect.gen(function* () {
      yield* upStack(runtime, { snapshot: "x" });

      const commands = mocks.runCommand.mock.calls.map(([options]) => options.args.join(" "));
      expect(commands).toStrictEqual([
        "exec turbo run db:generate --filter @reintersect/database",
        "--filter @reintersect/database db:extensions",
        "--filter @reintersect/database exec prisma db push --accept-data-loss",
        "--filter @reintersect/database db:objects:apply",
        "--filter @reintersect/backend snapshot:restore -- --snapshot x",
        "--filter @reintersect/database db:seed:model-auth",
        "--filter @reintersect/backend meili:setup",
        "--filter @reintersect/background-jobs search:rebuild",
      ]);
      expect(
        mocks.setStackDataInitialized.mock.calls.map(([options]) => options.initialized),
      ).toEqual([false, true]);
      expect(mocks.setStackDataInitialized.mock.invocationCallOrder[1]).toBeGreaterThan(
        mocks.runCommand.mock.invocationCallOrder[5] ?? 0,
      );
      expect(mocks.runCommand).toHaveBeenNthCalledWith(
        7,
        expect.objectContaining({
          environment: expect.objectContaining({ MEILISEARCH_SKIP_MIGRATE: "true" }),
        }),
      );
    }).pipe(Effect.provide(BunContext.layer)),
  );

  it.effect("seeds fixtures for a new stack and leaves search indexes to meili:setup", () =>
    Effect.gen(function* () {
      mocks.leaseStack.mockReturnValue(Effect.succeed({ created: true, lease }));
      mocks.readCompose.mockReturnValue(Effect.succeed("f\n"));

      yield* upStack(runtime);

      const commands = mocks.runCommand.mock.calls.map(([options]) => options.args.join(" "));
      expect(commands).toStrictEqual([
        "exec turbo run db:generate --filter @reintersect/database",
        "--filter @reintersect/database db:extensions",
        "--filter @reintersect/database exec prisma db push --accept-data-loss",
        "--filter @reintersect/database db:objects:apply",
        "--filter @reintersect/database exec prisma db seed",
        "--filter @reintersect/background-jobs db:seed:activity",
        "--filter @reintersect/backend meili:setup",
      ]);
      expect(
        mocks.setStackDataInitialized.mock.calls.map(([options]) => options.initialized),
      ).toEqual([false, true]);
      expect(mocks.setStackDataInitialized.mock.invocationCallOrder[1]).toBeGreaterThan(
        mocks.runCommand.mock.invocationCallOrder[4] ?? 0,
      );
      expect(mocks.runCommand).toHaveBeenNthCalledWith(
        6,
        expect.not.objectContaining({
          environment: expect.objectContaining({ MEILISEARCH_SKIP_MIGRATE: "true" }),
        }),
      );
    }).pipe(Effect.provide(BunContext.layer)),
  );
});

describe("stack teardown", () => {
  it.effect("downs both the dev and e2e compose projects", () =>
    Effect.gen(function* () {
      yield* downStackResources(runtime, lease);

      const downCalls = mocks.compose.mock.calls.filter(([, , args]) => args[0] === "down");
      expect(downCalls.map((call) => call[3])).toStrictEqual([undefined, true]);
    }).pipe(Effect.provide(BunContext.layer)),
  );

  it.effect("still downs the e2e project when the dev down fails", () =>
    Effect.gen(function* () {
      mocks.compose.mockImplementation(
        (_runtime: StackRuntime, _lease: unknown, args: ReadonlyArray<string>, e2e?: boolean) =>
          e2e ? Effect.void : Effect.fail(composeFailure(args)),
      );

      const exit = yield* downStackResources(runtime, lease).pipe(Effect.exit);

      expect(exit._tag).toBe("Failure");
      const downCalls = mocks.compose.mock.calls.filter(([, , args]) => args[0] === "down");
      expect(downCalls.map((call) => call[3])).toStrictEqual([undefined, true]);
    }).pipe(Effect.provide(BunContext.layer)),
  );
});
