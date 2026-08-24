import type { StackRuntime } from "#types";
import { BunContext } from "@effect/platform-bun";
import { describe, expect, it } from "@effect/vitest";
import { Effect, Exit } from "effect";
import { beforeEach, vi } from "vitest";
import { createStackLease } from "#identity";
import { execInStack } from "#operations";

const mocks = vi.hoisted(() => ({ requireLease: vi.fn(), runCommand: vi.fn() }));

vi.mock("#compose", () => ({ requireLease: mocks.requireLease }));
vi.mock("#process", () => ({
  processIsAlive: () => Effect.succeed(false),
  runCommand: mocks.runCommand,
}));

const runtime = {
  cwd: "/tmp/operations-test",
  environment: {},
  pid: process.pid,
  stateDirectory: "/tmp/operations-test-state",
} satisfies StackRuntime;

beforeEach(() => {
  vi.clearAllMocks();
  mocks.requireLease.mockReturnValue(
    Effect.succeed(
      createStackLease({
        createdAt: 1,
        ownerPid: process.pid,
        slot: 0,
        worktreePath: runtime.cwd,
      }),
    ),
  );
  mocks.runCommand.mockReturnValue(Effect.void);
});

describe("stack exec", () => {
  it.effect("blocks schema mutation while Zero may be active", () =>
    Effect.gen(function* () {
      const exit = yield* execInStack(runtime, [
        "pnpm",
        "--filter",
        "@reintersect/database",
        "exec",
        "prisma",
        "db",
        "push",
      ]).pipe(Effect.exit);

      expect(Exit.isFailure(exit)).toBe(true);
      expect(mocks.runCommand).not.toHaveBeenCalled();
    }).pipe(Effect.provide(BunContext.layer)),
  );

  it.effect("blocks package scripts that combine schema mutation and seeding", () =>
    Effect.gen(function* () {
      const exit = yield* execInStack(runtime, [
        "pnpm",
        "--filter",
        "@reintersect/database",
        "db:pushseed",
      ]).pipe(Effect.exit);

      expect(Exit.isFailure(exit)).toBe(true);
      expect(mocks.runCommand).not.toHaveBeenCalled();
    }).pipe(Effect.provide(BunContext.layer)),
  );

  it.effect("adds Prisma consent to database scripts", () =>
    Effect.gen(function* () {
      yield* execInStack(runtime, ["pnpm", "--filter", "@reintersect/database", "db:seed"]);

      expect(mocks.runCommand).toHaveBeenCalledOnce();
      expect(mocks.runCommand).toHaveBeenCalledWith(
        expect.objectContaining({
          environment: expect.objectContaining({
            PRISMA_USER_CONSENT_FOR_DANGEROUS_AI_ACTION:
              "The repository owner authorised destructive Prisma operations against worktree-local dev-stack databases, which are disposable by design.",
          }),
        }),
      );
    }).pipe(Effect.provide(BunContext.layer)),
  );

  it.effect("does not add Prisma consent to ordinary stack-scoped commands", () =>
    Effect.gen(function* () {
      yield* execInStack(runtime, ["echo", "ready"]);

      expect(mocks.runCommand).toHaveBeenCalledWith(
        expect.objectContaining({
          environment: expect.not.objectContaining({
            PRISMA_USER_CONSENT_FOR_DANGEROUS_AI_ACTION: expect.any(String),
          }),
        }),
      );
    }).pipe(Effect.provide(BunContext.layer)),
  );
});
