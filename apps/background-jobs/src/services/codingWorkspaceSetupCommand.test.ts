import type { VercelSandboxInstance } from "@reintersect/effect/services";
import type { WorkspaceSetupStep } from "./codingWorkspaceSetupTypes";
import { Buffer } from "node:buffer";
import { describe, expect, it } from "@effect/vitest";
import { Deferred, Effect, Fiber, Ref } from "effect";
import { makeSetupCommandRunner } from "./codingWorkspaceSetupCommand";
import { OUTPUT_LIMIT } from "./codingWorkspaceTypes";

const environment = { values: { API_KEY: "super-secret" }, sensitiveValues: ["super-secret"] };
const target = {
  repositoryId: "repo-1",
  repositoryPath: "/reintersect/sandbox/repo",
  workspaceId: "workspace-1",
};

const completedSnapshot = (output: string, exitCode = 0) => {
  const frame = JSON.stringify({ stream: "stdout", data: Buffer.from(output).toString("base64") });
  const stdout = `${Buffer.from(`${frame}\n`).toString("base64")}\n===\n${JSON.stringify({ exitCode, signal: null })}`;
  return { commandId: "observe", exitCode: 0, output: stdout, stdout, stderr: "" };
};

describe("setup command runner", () => {
  it.effect(
    "preserves reserved order and serializes full progress during concurrent commands",
    () =>
      Effect.gen(function* () {
        const started = yield* Ref.make<ReadonlyArray<string>>([]);
        const bothStarted = yield* Deferred.make<void>();
        const secondFinished = yield* Deferred.make<void>();
        const callbacks = yield* Ref.make(0);
        const maxCallbacks = yield* Ref.make(0);
        const snapshots = yield* Ref.make<ReadonlyArray<ReadonlyArray<WorkspaceSetupStep>>>([]);
        const releases = yield* Ref.make<ReadonlyArray<string>>([]);

        const onProgress = (snapshot: ReadonlyArray<WorkspaceSetupStep>) =>
          Effect.gen(function* () {
            const active = yield* Ref.updateAndGet(callbacks, (count) => count + 1);
            yield* Ref.update(maxCallbacks, (max) => Math.max(max, active));
            yield* Effect.yieldNow();
            yield* Ref.update(snapshots, (current) => [...current, snapshot]);
            yield* Ref.update(callbacks, (count) => count - 1);
            if (snapshot[1]?.output !== undefined && snapshot[1].output !== "")
              yield* Deferred.succeed(secondFinished, undefined);
          });
        const sandbox = {
          startCommand: ({
            args,
            ownership,
          }: {
            readonly args: ReadonlyArray<string>;
            readonly ownership: string;
          }) =>
            Effect.gen(function* () {
              const id = args[1] ?? "";
              const commands = yield* Ref.updateAndGet(started, (current) => [...current, id]);
              const progress = yield* Ref.get(snapshots);

              expect(progress.at(-1)).toHaveLength(commands.length);
              expect(ownership).toBe("foreground");
              if (commands.length === 2) yield* Deferred.succeed(bothStarted, undefined);
              yield* Deferred.await(bothStarted);
              return yield* Effect.acquireRelease(Effect.succeed({ id }), () =>
                Ref.update(releases, (current) => [...current, id]),
              );
            }),
          executeCommand: ({ command }: { readonly command: string }) =>
            Effect.gen(function* () {
              const ids = yield* Ref.get(started);
              const index = command.includes(ids[0] ?? "") ? 0 : 1;
              if (index === 0) yield* Deferred.await(secondFinished);
              return completedSnapshot(`output-${index} super-secret`);
            }),
        } as unknown as VercelSandboxInstance;
        const runner = yield* makeSetupCommandRunner({
          target: { ...target, sandbox, onProgress },
          environment,
          timeoutSeconds: 30,
        });
        yield* Effect.all(
          [runner.run("first", "echo super-secret"), runner.run("second", "echo super-secret")],
          { concurrency: 2 },
        );
        const steps = yield* runner.steps;
        const progress = yield* Ref.get(snapshots);

        expect(steps).toEqual([
          { command: "echo [Redacted]", output: "output-0 [Redacted]", state: "completed" },
          { command: "echo [Redacted]", output: "output-1 [Redacted]", state: "completed" },
        ]);
        expect(progress.map((snapshot) => snapshot.length)).toEqual([0, 1, 2, 2, 2]);
        expect(progress[1]?.[0]?.state).toBe("running");
        expect(progress[2]?.every(({ state }) => state === "running")).toBe(true);
        expect(progress[3]?.[0]?.state).toBe("running");
        expect(progress[3]?.[1]?.state).toBe("completed");
        expect(progress[3]?.[0]?.output).toBe("");
        expect(progress[3]?.[1]?.output).toBe("output-1 [Redacted]");
        expect(progress.at(-1)).toEqual(steps);
        expect(yield* Ref.get(maxCallbacks)).toBe(1);
        expect(yield* Ref.get(releases)).toHaveLength(2);
        expect(JSON.stringify(progress)).not.toContain("super-secret");
      }),
  );

  it.effect("bounds and redacts failed command output without duplicating its step", () =>
    Effect.gen(function* () {
      const sandbox = {
        startCommand: () => Effect.succeed({ id: "command-1" }),
        executeCommand: () =>
          Effect.succeed(completedSnapshot(`${"x".repeat(OUTPUT_LIMIT * 2)} super-secret`, 1)),
      } as unknown as VercelSandboxInstance;
      const runner = yield* makeSetupCommandRunner({
        target: { ...target, sandbox },
        environment,
        timeoutSeconds: 30,
      });
      const error = yield* runner.run("initialize", "echo super-secret").pipe(Effect.flip);
      const steps = yield* runner.steps;

      expect(error).toMatchObject({
        _tag: "CodingWorkspaceSetupError",
        operation: "initialize",
        command: "echo [Redacted]",
      });
      expect("output" in error && error.output?.length).toBe(2048);
      expect(steps).toHaveLength(1);
      expect(steps[0]?.state).toBe("failed");
      expect(steps[0]?.output.length).toBe(OUTPUT_LIMIT);
      expect(JSON.stringify({ error, steps })).not.toContain("super-secret");
    }),
  );

  it.effect("cancels the foreground command and marks its reserved step failed", () =>
    Effect.gen(function* () {
      const started = yield* Deferred.make<void>();
      const released = yield* Ref.make(false);

      const sandbox = {
        startCommand: () =>
          Effect.acquireRelease(
            Deferred.succeed(started, undefined).pipe(Effect.as({ id: "command-1" })),
            () => Ref.set(released, true),
          ),
        executeCommand: () => Effect.never,
      } as unknown as VercelSandboxInstance;
      const runner = yield* makeSetupCommandRunner({
        target: { ...target, sandbox },
        environment,
        timeoutSeconds: 30,
      });
      const fiber = yield* runner.run("initialize", "slow command").pipe(Effect.fork);
      yield* Deferred.await(started);
      yield* Fiber.interrupt(fiber);

      expect(yield* Ref.get(released)).toBe(true);
      expect(yield* runner.steps).toEqual([
        { command: "slow command", output: "", state: "failed" },
      ]);
    }),
  );
});
