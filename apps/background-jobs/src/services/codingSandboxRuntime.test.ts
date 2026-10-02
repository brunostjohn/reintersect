import { Buffer } from "node:buffer";
import { describe, expect, it } from "@effect/vitest";
import {
  VercelSandbox,
  VercelSandboxCommandNotFoundError,
  type VercelSandboxInstance,
  VercelSandboxOperationFailedError,
} from "@reintersect/effect/services";
import { Effect, Layer } from "effect";
import {
  CodingSandboxRuntime,
  CodingSandboxRuntimeError,
} from "#exports/services/codingSandboxRuntime";
import { CodingSandboxRuntimeLive } from "./codingSandboxRuntime";

interface RuntimeLayerOptions {
  readonly commands?: Array<string>;
  readonly output?: Uint8Array;
  readonly providerStatus: "running" | "finished";
  readonly status: string | null;
}

const snapshotStdout = (command: string, options: RuntimeLayerOptions) => {
  const offset = Number(/tail -c \+(\d+)/.exec(command)?.[1] ?? "1") - 1;
  const output = options.output ?? Buffer.alloc(0);
  const encoded = Buffer.from(output).subarray(Math.min(offset, output.length)).toString("base64");

  return `${encoded}\n===\n${options.status ?? ""}`;
};

const runtimeLayer = (options: RuntimeLayerOptions) => {
  const sandbox = {
    getCommand: () => Effect.succeed({ status: options.providerStatus }),
    executeCommand: ({ command }: { command: string }) => {
      options.commands?.push(command);

      return Effect.succeed({
        commandId: "observe",
        exitCode: 0,
        output: snapshotStdout(command, options),
        stderr: "",
        stdout: snapshotStdout(command, options),
      });
    },
  } as unknown as VercelSandboxInstance;
  const vercel = Layer.succeed(VercelSandbox, {
    getSandboxWithoutResume: () => Effect.succeed(sandbox),
  } as unknown as VercelSandbox);

  return CodingSandboxRuntimeLive.pipe(Layer.provide(vercel));
};

const forgottenCommandLayer = CodingSandboxRuntimeLive.pipe(
  Layer.provide(
    Layer.succeed(VercelSandbox, {
      getSandboxWithoutResume: () =>
        Effect.succeed({
          getCommand: () =>
            Effect.fail(
              new VercelSandboxCommandNotFoundError({
                message: "The command no longer exists.",
                operation: "command.get",
                resourceId: "provider-command",
              }),
            ),
        } as unknown as VercelSandboxInstance),
    } as unknown as VercelSandbox),
  ),
);

const inspect = (cursor = 0) =>
  Effect.gen(function* () {
    const runtime = yield* CodingSandboxRuntime;

    return yield* runtime.inspectCommand({
      sandboxName: "sandbox",
      sessionId: "session",
      commandId: "provider-command",
      runtimeCommandId: "command",
      cursor,
    });
  });

describe("CodingSandboxRuntime", () => {
  it.effect("treats missing command files as a running command", () =>
    Effect.gen(function* () {
      const observation = yield* inspect();

      expect(observation).toStrictEqual({
        state: "Running",
        cursor: 0,
        chunks: [],
        outputTruncated: false,
        exitCode: undefined,
      });
    }).pipe(Effect.provide(runtimeLayer({ providerStatus: "running", status: null }))),
  );

  it.effect("maps durable and provider terminal states", () =>
    Effect.gen(function* () {
      const completed = yield* inspect().pipe(
        Effect.provide(
          runtimeLayer({
            providerStatus: "finished",
            status: JSON.stringify({ exitCode: 0, signal: null }),
          }),
        ),
      );
      const failed = yield* inspect().pipe(
        Effect.provide(
          runtimeLayer({
            providerStatus: "finished",
            status: JSON.stringify({ exitCode: 2, signal: null }),
          }),
        ),
      );
      const lost = yield* inspect().pipe(
        Effect.provide(runtimeLayer({ providerStatus: "finished", status: null })),
      );

      expect(completed.state).toBe("Completed");
      expect(completed.exitCode).toBe(0);
      expect(failed.state).toBe("Failed");
      expect(failed.exitCode).toBe(2);
      expect(lost.state).toBe("Lost");
    }),
  );

  it.effect("maps runner output limits separately from command failures", () =>
    Effect.gen(function* () {
      const observation = yield* inspect();

      expect(observation.state).toBe("OutputLimitExceeded");
    }).pipe(
      Effect.provide(
        runtimeLayer({
          providerStatus: "finished",
          status: JSON.stringify({
            exitCode: null,
            outputLimitExceeded: true,
            signal: "SIGTERM",
          }),
        }),
      ),
    ),
  );

  it.effect("reads ranged output through one observer snapshot command", () =>
    Effect.gen(function* () {
      const commands: Array<string> = [];
      const line = `${JSON.stringify({
        stream: "stderr",
        data: Buffer.from("warning\n").toString("base64"),
      })}\n`;
      const observation = yield* inspect().pipe(
        Effect.provide(
          runtimeLayer({
            commands,
            output: Buffer.from(line),
            providerStatus: "finished",
            status: JSON.stringify({ exitCode: 0, signal: null }),
          }),
        ),
      );

      expect(observation).toStrictEqual({
        state: "Completed",
        cursor: Buffer.byteLength(line),
        chunks: [{ cursor: Buffer.byteLength(line), stream: "Stderr", content: "warning\n" }],
        outputTruncated: false,
        exitCode: 0,
      });
      expect(commands).toHaveLength(1);
      expect(commands[0]).toContain("tail -c +1");
      expect(commands[0]).toContain("output.ndjson");
      expect(commands[0]).toContain("status.json");
    }),
  );

  it.effect("resumes reading from the stored cursor offset", () =>
    Effect.gen(function* () {
      const commands: Array<string> = [];
      const first = `${JSON.stringify({
        stream: "stdout",
        data: Buffer.from("one\n").toString("base64"),
      })}\n`;
      const second = `${JSON.stringify({
        stream: "stdout",
        data: Buffer.from("two\n").toString("base64"),
      })}\n`;
      const cursor = Buffer.byteLength(first);
      const observation = yield* inspect(cursor).pipe(
        Effect.provide(
          runtimeLayer({
            commands,
            output: Buffer.from(`${first}${second}`),
            providerStatus: "running",
            status: null,
          }),
        ),
      );

      expect(commands[0]).toContain(`tail -c +${cursor + 1}`);
      expect(observation.cursor).toBe(Buffer.byteLength(`${first}${second}`));
      expect(observation.chunks).toStrictEqual([
        {
          cursor: Buffer.byteLength(`${first}${second}`),
          stream: "Stdout",
          content: "two\n",
        },
      ]);
    }),
  );

  it.effect("clears credential rules before stopping, and stops even when the clear fails", () =>
    Effect.gen(function* () {
      const steps: Array<string> = [];
      const stopWith = (clear: Effect.Effect<void, VercelSandboxOperationFailedError>) =>
        CodingSandboxRuntime.pipe(
          Effect.flatMap((runtime) => runtime.stopSandbox("sandbox")),
          Effect.provide(
            CodingSandboxRuntimeLive.pipe(
              Layer.provide(
                Layer.succeed(VercelSandbox, {
                  getSandboxWithoutResume: () =>
                    Effect.succeed({
                      clearCredentialRules: clear.pipe(
                        Effect.tap(() => Effect.sync(() => steps.push("clear"))),
                      ),
                      stop: Effect.sync(() => {
                        steps.push("stop");
                      }),
                    } as unknown as VercelSandboxInstance),
                } as unknown as VercelSandbox),
              ),
            ),
          ),
        );

      yield* stopWith(Effect.void);

      const failure = yield* stopWith(
        Effect.fail(
          new VercelSandboxOperationFailedError({
            message: "The Vercel sandbox operation failed",
            operation: "sandbox.clearCredentialRules",
          }),
        ),
      ).pipe(Effect.flip);

      expect(steps).toStrictEqual(["clear", "stop", "stop"]);
      expect(failure).toBeInstanceOf(CodingSandboxRuntimeError);
    }),
  );

  it.effect("treats a command the provider has forgotten as already stopped", () =>
    Effect.gen(function* () {
      const runtime = yield* CodingSandboxRuntime;

      expect(
        yield* runtime.stopCommand({ sandboxName: "sandbox", commandId: "provider-command" }),
      ).toBeUndefined();
    }).pipe(Effect.provide(forgottenCommandLayer)),
  );
});
