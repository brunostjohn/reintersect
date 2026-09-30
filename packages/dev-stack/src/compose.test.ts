import type { StackRuntime } from "#types";
import { BunContext } from "@effect/platform-bun";
import { describe, expect, it } from "@effect/vitest";
import { Effect } from "effect";
import { beforeEach, vi } from "vitest";
import { registerAliases, unregisterAliases } from "#compose";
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

const SANDBOX_PREVIEW_ENVIRONMENT = {
  STACK_PUBLIC_BACKEND_URL: "https://20200-backend-reintersect-abcdef.previews.reintersect.com",
  STACK_PUBLIC_DASHBOARD_URL: "https://20202-dashboard-reintersect-abcdef.previews.reintersect.com",
  STACK_PUBLIC_ZERO_URL: "https://20213-zero-reintersect-abcdef.previews.reintersect.com",
};

const proxyArgs = () => mocks.runCommand.mock.calls[0]?.[0].args as ReadonlyArray<string>;

beforeEach(() => {
  vi.clearAllMocks();
  mocks.runCommand.mockReturnValue(Effect.void);
  mocks.runCommandResult.mockReturnValue(
    Effect.succeed({
      exitCode: 1,
      stderr: 'Error: No alias found for "missing.localhost".',
      stdout: "",
    }),
  );
});

describe("compose proxy", () => {
  it.effect("starts the shared Portless proxy on the LAN", () =>
    Effect.gen(function* () {
      yield* registerAliases(runtime, lease);

      expect(proxyArgs()).toStrictEqual([
        "exec",
        "portless",
        "proxy",
        "start",
        "--https",
        "--lan",
        "-p",
        "1355",
      ]);
    }).pipe(Effect.provide(BunContext.layer)),
  );

  it.effect("keeps the proxy off the LAN while a sandbox preview owns the stack", () =>
    Effect.gen(function* () {
      yield* registerAliases({ ...runtime, environment: SANDBOX_PREVIEW_ENVIRONMENT }, lease);

      expect(proxyArgs()).toStrictEqual([
        "exec",
        "portless",
        "proxy",
        "start",
        "--https",
        "-p",
        "1355",
      ]);
    }).pipe(Effect.provide(BunContext.layer)),
  );
});

describe("compose aliases", () => {
  it.effect("treats absent Portless aliases as already removed", () =>
    Effect.gen(function* () {
      yield* unregisterAliases(runtime, lease);

      expect(mocks.runCommandResult).toHaveBeenCalledTimes(6);
      expect(
        mocks.runCommandResult.mock.calls.map(([options]) => options.args.at(-1)),
      ).toStrictEqual([
        `dashboard.${lease.slug}.reintersect`,
        `api.${lease.slug}.reintersect`,
        `zero.${lease.slug}.reintersect`,
        `search.${lease.slug}.reintersect`,
        `inspector.${lease.slug}.reintersect`,
        `shared.${lease.slug}.reintersect`,
      ]);
    }).pipe(Effect.provide(BunContext.layer)),
  );

  it.effect("routes the share app alias to its leased port", () =>
    Effect.gen(function* () {
      yield* registerAliases(runtime, lease);

      expect(mocks.runCommand.mock.calls.map(([options]) => options.args)).toContainEqual([
        "exec",
        "portless",
        "alias",
        `shared.${lease.slug}.reintersect`,
        "20009",
        "--force",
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
