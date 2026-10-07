import type { VercelSandboxInstance } from "@reintersect/effect/services";
import { describe, expect, it } from "@effect/vitest";
import { VercelSandboxOperationFailedError } from "@reintersect/effect/services";
import { Duration, Effect, Exit, Fiber, TestClock } from "effect";
import { bridgeAlive, reapStaleBridges } from "./harnessBridgeProcesses";

interface Execution {
  readonly command: string;
  readonly sudo: boolean;
}

interface SandboxFixtureOptions {
  readonly killed?: string;
  readonly busyProbes?: number;
  readonly reapFails?: boolean;
  readonly probeFails?: boolean;
}

const sandboxFailure = (operation: string) =>
  new VercelSandboxOperationFailedError({
    message: "The Vercel sandbox operation failed",
    operation,
  });

const isPortProbe = ({ command }: Execution) => command.includes("/dev/tcp/");

const sandboxFixture = ({
  killed = "0",
  busyProbes = 0,
  reapFails = false,
  probeFails = false,
}: SandboxFixtureOptions = {}) => {
  const executions: Array<Execution> = [];
  const portProbes = () => executions.filter(isPortProbe).length;

  const wrapper = {
    executeCommand: ({ command, sudo }: { readonly command: string; readonly sudo?: boolean }) =>
      Effect.suspend(() => {
        const execution = { command, sudo: sudo === true };
        const reaping = command.includes("kill -KILL");
        const probing = isPortProbe(execution);

        executions.push(execution);

        if (reaping && reapFails) return Effect.fail(sandboxFailure("command.run"));
        if (probing && probeFails) return Effect.fail(sandboxFailure("command.run"));

        return Effect.succeed({
          commandId: "command-1",
          exitCode: probing && portProbes() <= busyProbes ? 1 : 0,
          output: "",
          stderr: "",
          stdout: reaping ? `${killed}\n` : "",
        });
      }),
  } as unknown as VercelSandboxInstance;

  return { executions, portProbes, wrapper };
};

describe("reapStaleBridges", () => {
  it.effect("kills every stale bridge as root before checking the bridge port", () => {
    const sandbox = sandboxFixture({ killed: "3" });

    return Effect.gen(function* () {
      yield* reapStaleBridges({ conversationId: "conversation-1", wrapper: sandbox.wrapper });

      const [reap, probe] = sandbox.executions;

      expect(sandbox.executions).toHaveLength(2);
      expect(reap?.sudo).toBe(true);
      expect(reap?.command).toContain(
        "'[.]harness-bootstrap/claude-code/[b]ridge[.]mjs|[.]harness-bootstrap/codex/[b]ridge[.]mjs'",
      );
      expect(reap?.command).toContain("lsof -t -iTCP:3198 -sTCP:LISTEN");
      expect(reap?.command).toContain(`kill -KILL -- "-$pid"`);
      expect(reap?.command).toContain(`pkill -KILL -P "$pid"`);
      expect(probe?.command).toContain("/dev/tcp/127.0.0.1/3198");
    });
  });

  it.effect("polls until the old bridge lets go of the port", () => {
    const sandbox = sandboxFixture({ killed: "1", busyProbes: 2 });

    return Effect.gen(function* () {
      const fiber = yield* reapStaleBridges({
        conversationId: "conversation-1",
        wrapper: sandbox.wrapper,
      }).pipe(Effect.fork);

      yield* TestClock.adjust(Duration.seconds(2));

      expect(Exit.isSuccess(yield* Fiber.await(fiber))).toBe(true);
      expect(sandbox.portProbes()).toBe(3);
    });
  });

  it.effect("stops waiting after about ten seconds and lets the turn carry on", () => {
    const sandbox = sandboxFixture({ killed: "1", busyProbes: Number.POSITIVE_INFINITY });

    return Effect.gen(function* () {
      const fiber = yield* reapStaleBridges({
        conversationId: "conversation-1",
        wrapper: sandbox.wrapper,
      }).pipe(Effect.fork);

      yield* TestClock.adjust(Duration.seconds(9));

      expect(fiber.unsafePoll()).toBeNull();

      yield* TestClock.adjust(Duration.seconds(3));

      expect(Exit.isSuccess(yield* Fiber.await(fiber))).toBe(true);
      expect(sandbox.portProbes()).toBeGreaterThan(20);
    });
  });

  it.effect("lets the turn carry on without probing when the kill command fails", () => {
    const sandbox = sandboxFixture({ reapFails: true });

    return Effect.gen(function* () {
      const exit = yield* reapStaleBridges({
        conversationId: "conversation-1",
        wrapper: sandbox.wrapper,
      }).pipe(Effect.exit);

      expect(Exit.isSuccess(exit)).toBe(true);
      expect(sandbox.portProbes()).toBe(0);
    });
  });

  it.effect("does not keep polling a sandbox that cannot run the port check", () => {
    const sandbox = sandboxFixture({ probeFails: true });

    return Effect.gen(function* () {
      const exit = yield* reapStaleBridges({
        conversationId: "conversation-1",
        wrapper: sandbox.wrapper,
      }).pipe(Effect.exit);

      expect(Exit.isSuccess(exit)).toBe(true);
      expect(sandbox.portProbes()).toBe(1);
    });
  });
});

describe("bridgeAlive", () => {
  it.effect("looks only for the bridge of the agent kind being resumed", () => {
    const sandbox = sandboxFixture();

    return Effect.gen(function* () {
      expect(yield* bridgeAlive(sandbox.wrapper, "codex")).toBe(true);
      expect(sandbox.executions).toStrictEqual([
        { command: "pgrep -f '[.]harness-bootstrap/codex/[b]ridge[.]mjs'", sudo: false },
      ]);
    });
  });
});
