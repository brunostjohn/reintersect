import type { StackRuntime } from "#types";
import { BunContext } from "@effect/platform-bun";
import { describe, expect, it } from "@effect/vitest";
import { Effect } from "effect";
import { beforeEach, vi } from "vitest";
import { unregisterAliases } from "#compose";
import { createStackLease } from "#identity";
import { StackCommandError } from "#types";

const mocks = vi.hoisted(() => ({
  runCommand: vi.fn(),
  runCommandResult: vi.fn(),
}));

vi.mock("#process", () => ({
  runCommand: mocks.runCommand,
  runCommandResult: mocks.runCommandResult,
}));

const runtime = {
  cwd: "/tmp/compose-test",
  environment: {},
  pid: process.pid,
  stateDirectory: "/tmp/compose-test-state",
} satisfies StackRuntime;

const lease = createStackLease({
  createdAt: 1,
  ownerPid: runtime.pid,
  slot: 0,
  worktreePath: runtime.cwd,
});

beforeEach(() => {
  vi.clearAllMocks();
  mocks.runCommandResult.mockReturnValue(
    Effect.succeed({
      exitCode: 1,
      stderr: 'Error: No alias found for "missing.localhost".',
      stdout: "",
    }),
  );
});

describe("compose aliases", () => {
  it.effect("treats absent Portless aliases as already removed", () =>
    Effect.gen(function* () {
      yield* unregisterAliases(runtime, lease);

      expect(mocks.runCommandResult).toHaveBeenCalledTimes(5);
      expect(
        mocks.runCommandResult.mock.calls.map(([options]) => options.args.at(-1)),
      ).toStrictEqual([
        `dashboard.${lease.slug}.reintersect`,
        `api.${lease.slug}.reintersect`,
        `zero.${lease.slug}.reintersect`,
        `search.${lease.slug}.reintersect`,
        `inspector.${lease.slug}.reintersect`,
      ]);
    }).pipe(Effect.provide(BunContext.layer)),
  );

  it.effect("preserves unexpected Portless failures", () =>
    Effect.gen(function* () {
      mocks.runCommandResult.mockReturnValue(
        Effect.succeed({ exitCode: 1, stderr: "Portless state is unreadable", stdout: "" }),
      );

      const error = yield* unregisterAliases(runtime, lease).pipe(Effect.flip);

      expect(error).toStrictEqual(
        new StackCommandError({
          command: `pnpm exec portless alias --remove dashboard.${lease.slug}.reintersect`,
          exitCode: 1,
          message: "Portless state is unreadable",
        }),
      );
      expect(mocks.runCommandResult).toHaveBeenCalledOnce();
    }).pipe(Effect.provide(BunContext.layer)),
  );
});
