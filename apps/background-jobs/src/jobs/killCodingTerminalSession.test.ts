import { describe, expect, it } from "@effect/vitest";
import { PrismaService } from "@reintersect/database";
import {
  VercelSandbox,
  VercelSandboxNotFoundError,
  VercelSandboxRateLimitedError,
} from "@reintersect/effect/services";
import { Effect, Exit, Layer, Option } from "effect";
import { KillCodingTerminalSession } from "./killCodingTerminalSession";

interface FixtureOptions {
  readonly sandboxState?: "Running" | "Stopped" | "Provisioning" | null;
  readonly exitCode?: number;
  readonly lookupFailure?: VercelSandboxNotFoundError | VercelSandboxRateLimitedError;
}

const fixture = ({
  sandboxState = "Running",
  exitCode = 0,
  lookupFailure,
}: FixtureOptions = {}) => {
  const lookups: string[] = [];
  const commands: unknown[] = [];

  const layer = Layer.mergeAll(
    Layer.succeed(PrismaService, {
      memberAgentConversationCodingSandbox: {
        findUnique: () =>
          Effect.succeed(
            sandboxState === null
              ? null
              : { state: sandboxState, vercelSandboxName: "provider-name" },
          ),
      },
    } as unknown as PrismaService),
    Layer.succeed(VercelSandbox, {
      getSandboxWithoutResume: (name: string) =>
        Effect.sync(() => lookups.push(name)).pipe(
          Effect.zipRight(lookupFailure === undefined ? Effect.void : Effect.fail(lookupFailure)),
          Effect.as({
            runCommand: (options: unknown) =>
              Effect.sync(() => commands.push(options)).pipe(
                Effect.as({ commandId: "command", exitCode, output: "", stderr: "", stdout: "" }),
              ),
          }),
        ),
    } as unknown as VercelSandbox),
  );

  return { lookups, commands, layer };
};

const run = (test: ReturnType<typeof fixture>) =>
  KillCodingTerminalSession.run(
    { conversationId: "conversation", tabId: "tab-1" },
    Option.none(),
  ).pipe(Effect.provide(test.layer), Effect.exit);

describe("KillCodingTerminalSession", () => {
  it.effect("kills the tab's tmux session with argv, never a shell string", () =>
    Effect.gen(function* () {
      const test = fixture();

      const exit = yield* run(test);

      expect(Exit.isSuccess(exit)).toBe(true);
      expect(test.lookups).toStrictEqual(["provider-name"]);
      expect(test.commands).toStrictEqual([
        { command: "tmux", args: ["kill-session", "-t", "rei-tab-1"] },
      ]);
    }),
  );

  it.effect("ignores a session that is already gone", () =>
    Effect.gen(function* () {
      const test = fixture({ exitCode: 1 });

      const exit = yield* run(test);

      expect(Exit.isSuccess(exit)).toBe(true);
      expect(test.commands).toHaveLength(1);
    }),
  );

  it.effect("skips sandboxes that are not running", () =>
    Effect.gen(function* () {
      const stopped = fixture({ sandboxState: "Stopped" });
      const provisioning = fixture({ sandboxState: "Provisioning" });
      const missing = fixture({ sandboxState: null });

      yield* run(stopped);
      yield* run(provisioning);
      yield* run(missing);

      expect([...stopped.lookups, ...provisioning.lookups, ...missing.lookups]).toStrictEqual([]);
    }),
  );

  it.effect("treats a sandbox that vanished mid-kill as done", () =>
    Effect.gen(function* () {
      const test = fixture({
        lookupFailure: new VercelSandboxNotFoundError({
          message: "gone",
          operation: "sandbox.get",
        }),
      });

      const exit = yield* run(test);

      expect(Exit.isSuccess(exit)).toBe(true);
      expect(test.commands).toStrictEqual([]);
    }),
  );

  it.effect("fails the job on other provider errors", () =>
    Effect.gen(function* () {
      const test = fixture({
        lookupFailure: new VercelSandboxRateLimitedError({
          message: "slow down",
          operation: "sandbox.get",
        }),
      });

      const exit = yield* run(test);

      expect(Exit.isFailure(exit)).toBe(true);
    }),
  );
});
