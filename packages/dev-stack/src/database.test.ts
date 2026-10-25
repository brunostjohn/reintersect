import type { StackRuntime } from "#types";
import { BunContext } from "@effect/platform-bun";
import { describe, expect, it } from "@effect/vitest";
import { Effect } from "effect";
import { beforeEach, vi } from "vitest";
import { syncDatabase } from "#database";
import { createStackLease } from "#identity";

const mocks = vi.hoisted(() => ({
  claimMaintenance: vi.fn(),
  compose: vi.fn(),
  printLease: vi.fn(),
  printValue: vi.fn(),
  processIsAlive: vi.fn(),
  requireLease: vi.fn(),
  releaseMaintenance: vi.fn(),
  runCommand: vi.fn(),
  startStack: vi.fn(),
  stopStack: vi.fn(),
  updateStackSource: vi.fn(),
  waitFor: vi.fn(),
}));

vi.mock("#compose", () => ({
  compose: mocks.compose,
  requireLease: mocks.requireLease,
  waitFor: mocks.waitFor,
}));
vi.mock("#display", () => ({ printLease: mocks.printLease, printValue: mocks.printValue }));
vi.mock("#maintenance", () => ({
  claimMaintenance: mocks.claimMaintenance,
  releaseMaintenance: mocks.releaseMaintenance,
}));
vi.mock("#process", () => ({
  processIsAlive: mocks.processIsAlive,
  runCommand: mocks.runCommand,
}));
vi.mock("#registry", () => ({ updateStackSource: mocks.updateStackSource }));
vi.mock("#source", () => ({
  currentStackSource: () =>
    Effect.succeed({ databaseHash: "database", head: "head", workspaceHash: "workspace" }),
}));
vi.mock("#start-supervisor", () => ({ startStack: mocks.startStack }));
vi.mock("#stop-supervisor", () => ({ stopStack: mocks.stopStack }));

const runtime = {
  cwd: "/tmp/database-reconcile",
  environment: {},
  pid: process.pid,
  stateDirectory: "/tmp/database-reconcile-state",
} satisfies StackRuntime;

const lease = createStackLease({
  createdAt: 1,
  ownerPid: process.pid,
  slot: 0,
  worktreePath: runtime.cwd,
});

beforeEach(() => {
  vi.clearAllMocks();
  mocks.claimMaintenance.mockReturnValue(
    Effect.succeed({ ownerPid: process.pid, ownershipToken: "maintenance", startedAt: 1 }),
  );
  mocks.compose.mockReturnValue(Effect.void);
  mocks.printLease.mockReturnValue(Effect.void);
  mocks.printValue.mockReturnValue(Effect.void);
  mocks.processIsAlive.mockReturnValue(Effect.succeed(false));
  mocks.requireLease.mockReturnValue(Effect.succeed(lease));
  mocks.releaseMaintenance.mockReturnValue(Effect.void);
  mocks.runCommand.mockReturnValue(Effect.void);
  mocks.startStack.mockReturnValue(Effect.succeed(lease));
  mocks.stopStack.mockReturnValue(Effect.void);
  mocks.updateStackSource.mockReturnValue(Effect.succeed(lease));
  mocks.waitFor.mockReturnValue(Effect.void);
});

describe("database synchronization", () => {
  it.effect("previews without stopping services", () =>
    Effect.gen(function* () {
      yield* syncDatabase(runtime, { dryRun: true, json: false });

      expect(mocks.stopStack).not.toHaveBeenCalled();
      expect(mocks.compose).not.toHaveBeenCalled();
      expect(mocks.runCommand).not.toHaveBeenCalled();
    }).pipe(Effect.provide(BunContext.layer)),
  );

  it.effect("stops the watcher and Zero before applying db push and the database objects", () =>
    Effect.gen(function* () {
      yield* syncDatabase(runtime, { dryRun: false, json: false });

      expect(mocks.stopStack).toHaveBeenCalledWith(
        expect.objectContaining({
          environment: expect.objectContaining({
            REINTERSECT_STACK_MAINTENANCE_TOKEN: "maintenance",
          }),
        }),
        { retainLease: true, retainResources: true },
      );
      expect(mocks.compose.mock.calls[0]?.[2]).toStrictEqual(["stop", "zero-cache"]);
      expect(mocks.compose.mock.calls[1]?.[2]).toStrictEqual([
        "up",
        "-d",
        "redis",
        "postgres",
        "meilisearch",
        "toxiproxy",
        "toxiproxy-init",
      ]);
      expect(mocks.waitFor.mock.invocationCallOrder[0]).toBeLessThan(
        mocks.runCommand.mock.invocationCallOrder[0] ?? 0,
      );
      expect(mocks.runCommand).toHaveBeenCalledTimes(4);
      expect(mocks.runCommand).toHaveBeenNthCalledWith(1, {
        command: "pnpm",
        args: ["exec", "turbo", "run", "db:generate", "--filter", "@reintersect/database"],
        cwd: runtime.cwd,
        environment: expect.objectContaining({
          STACK_DATABASE_URL: expect.stringContaining("postgresql://postgres:postgres@127.0.0.1:"),
        }),
      });
      expect(mocks.runCommand).toHaveBeenNthCalledWith(2, {
        command: "pnpm",
        args: ["--filter", "@reintersect/database", "db:extensions"],
        cwd: runtime.cwd,
        environment: expect.objectContaining({
          STACK_DATABASE_URL: expect.stringContaining("postgresql://"),
        }),
      });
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
      expect(mocks.runCommand).toHaveBeenLastCalledWith({
        command: "pnpm",
        args: ["--filter", "@reintersect/database", "db:objects:apply"],
        cwd: runtime.cwd,
        environment: expect.objectContaining({
          STACK_DATABASE_URL: expect.stringContaining("postgresql://"),
        }),
      });
      expect(mocks.compose.mock.calls[2]?.[2]).toStrictEqual([
        "up",
        "-d",
        "--no-deps",
        "zero-cache",
      ]);
      expect(mocks.compose.mock.invocationCallOrder[0]).toBeLessThan(
        mocks.runCommand.mock.invocationCallOrder[0] ?? 0,
      );
      expect(mocks.claimMaintenance.mock.invocationCallOrder[0]).toBeLessThan(
        mocks.stopStack.mock.invocationCallOrder[0] ?? 0,
      );
      expect(mocks.releaseMaintenance.mock.invocationCallOrder[0]).toBeGreaterThan(
        mocks.updateStackSource.mock.invocationCallOrder[0] ?? 0,
      );
      expect(mocks.startStack).toHaveBeenCalledOnce();
    }).pipe(Effect.provide(BunContext.layer)),
  );

  it.effect("rechecks E2E ownership after maintenance is acquired", () =>
    Effect.gen(function* () {
      const activeE2e = {
        ...lease,
        e2eLifecycle: {
          cwd: runtime.cwd,
          ownerPid: process.pid,
          ownershipToken: "e2e-owner",
          startedAt: 1,
          tokenPath: "/tmp/e2e-owner.lock",
        },
      };
      mocks.requireLease
        .mockReturnValueOnce(Effect.succeed(lease))
        .mockReturnValueOnce(Effect.succeed(activeE2e));
      mocks.processIsAlive.mockReturnValue(Effect.succeed(true));

      const exit = yield* syncDatabase(runtime, { dryRun: false, json: false }).pipe(Effect.exit);

      expect(exit._tag).toBe("Failure");
      expect(mocks.stopStack).not.toHaveBeenCalled();
      expect(mocks.runCommand).not.toHaveBeenCalled();
      expect(mocks.releaseMaintenance).toHaveBeenCalledOnce();
    }).pipe(Effect.provide(BunContext.layer)),
  );
});
