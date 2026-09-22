import { Buffer } from "node:buffer";
import { describe, expect, it } from "@effect/vitest";
import { PrismaService } from "@reintersect/database";
import { Effect, Layer } from "effect";
import { CodingConversationContext } from "#ai/tools/coding/context";
import { CodingSandboxRuntime } from "#exports/services/codingSandboxRuntime";
import { commandResult, readCommandOutput, stopCommand } from "./codingWorkspaceCommandResults";

const commandRow = (content: string, state = "Completed") => ({
  id: "command-1",
  vercelCommandId: "vercel-command-1",
  command: "run diagnostics",
  cwd: "/reintersect/sandbox/repositories/example",
  state,
  task: { id: "task-1" },
  startedAt: new Date("2026-08-29T12:00:00.000Z"),
  createdAt: new Date("2026-08-29T12:00:00.000Z"),
  finishedAt: new Date("2026-08-29T12:00:01.000Z"),
  exitCode: 0,
  outputBytes: Buffer.byteLength(content),
  outputLines: content.match(/\n/gu)?.length ?? 0,
  firstDiagnostic: "error: first diagnostic",
  sandbox: { vercelSandboxName: "vercel-sandbox-1" },
});

const layer = (content: string) =>
  Layer.succeed(PrismaService, {
    memberAgentConversationCodingCommand: {
      findFirst: () => Effect.succeed(commandRow(content)),
    },
    memberAgentConversationCodingCommandOutputChunk: {
      findMany: () =>
        Effect.succeed([
          {
            commandId: "command-1",
            content,
            cursor: 1,
            stream: "Stdout",
          },
        ]),
    },
  } as unknown as PrismaService);

const provideCommand = <A, E>(
  effect: Effect.Effect<A, E, PrismaService | CodingConversationContext>,
) =>
  effect.pipe(
    Effect.provideService(CodingConversationContext, { conversationId: "conversation-1" }),
  );

interface StopFixtureOptions {
  readonly state: string;
}

const stopFixture = ({ state }: StopFixtureOptions) => {
  const stops: Array<string> = [];
  const taskUpdates: Array<Record<string, unknown>> = [];
  const commandUpdates: Array<Record<string, unknown>> = [];
  const stopLayer = Layer.mergeAll(
    Layer.succeed(PrismaService, {
      $transaction: (effect: Effect.Effect<unknown>) => effect,
      memberAgentConversationCodingPreview: { updateMany: () => Effect.succeed({ count: 0 }) },
      memberAgentConversationCodingCommand: {
        findFirst: () => Effect.succeed(commandRow("", state)),
        findUniqueOrThrow: () => Effect.succeed({ firstDiagnostic: null, task: { id: "task-1" } }),
        updateMany: (request: Record<string, unknown>) =>
          Effect.sync(() => {
            commandUpdates.push(request);

            return { count: 1 };
          }),
      },
      memberAgentConversationTask: {
        updateMany: (request: Record<string, unknown>) =>
          Effect.sync(() => {
            taskUpdates.push(request);

            return { count: 1 };
          }),
        findUniqueOrThrow: () =>
          Effect.succeed({
            id: "task-1",
            conversationId: "conversation-1",
            kind: "Command",
            description: "run diagnostics",
            state: "Cancelled",
            summary: null,
            continuationState: "Disabled",
          }),
      },
      memberAgentConversationCodingCommandEnvironment: {
        deleteMany: () => Effect.succeed({ count: 1 }),
      },
      memberAgentConversationCodingCommandOutputChunk: {
        findMany: () => Effect.succeed([]),
      },
    } as unknown as PrismaService),
    Layer.succeed(CodingSandboxRuntime, {
      stopSandbox: () => Effect.die("unused"),
      inspectCommand: () => Effect.die("unused"),
      sendCommandInput: () => Effect.die("unused"),
      stopCommand: ({ commandId }: { readonly commandId: string }) =>
        Effect.sync(() => {
          stops.push(commandId);
        }),
    }),
  );

  return { commandUpdates, layer: stopLayer, stops, taskUpdates };
};

describe("stopCommand", () => {
  it.effect("cancels an active command through the runtime", () => {
    const fixture = stopFixture({ state: "Running" });

    return Effect.gen(function* () {
      const result = yield* stopCommand("command-1");

      expect(fixture.stops).toStrictEqual(["vercel-command-1"]);
      expect(fixture.taskUpdates[0]).toMatchObject({
        where: { commandId: "command-1" },
        data: { continuationState: "Disabled" },
      });
      expect(result.taskId).toBe("task-1");
    }).pipe(
      Effect.provideService(CodingConversationContext, { conversationId: "conversation-1" }),
      Effect.provide(fixture.layer),
    );
  });

  it.effect("returns the stored result for an already terminal command", () => {
    const fixture = stopFixture({ state: "Completed" });

    return Effect.gen(function* () {
      const result = yield* stopCommand("command-1");

      expect(fixture.stops).toStrictEqual([]);
      expect(fixture.taskUpdates).toStrictEqual([]);
      expect(fixture.commandUpdates).toStrictEqual([]);
      expect(result.status).toBe("completed");
    }).pipe(
      Effect.provideService(CodingConversationContext, { conversationId: "conversation-1" }),
      Effect.provide(fixture.layer),
    );
  });
});

describe("coding workspace command output", () => {
  it.effect("returns a compact model projection while retaining totals", () => {
    const content = `${"h".repeat(8 * 1024)}\n${"t".repeat(24 * 1024)}`;

    return Effect.gen(function* () {
      const result = yield* commandResult("command-1");

      expect(Buffer.byteLength(result.head ?? "")).toBe(4 * 1024);
      expect(Buffer.byteLength(result.tail ?? "")).toBe(12 * 1024);
      expect(result.totalBytes).toBe(Buffer.byteLength(content));
      expect(result.modelOutputTruncated).toBe(true);
      expect(result.diagnostic).toBe("error: first diagnostic");
    }).pipe(provideCommand, Effect.provide(layer(content)));
  });

  it.effect("folds repeated lines and surfaces key diagnostic lines", () => {
    const repeated = Array.from({ length: 40 }, () => "Progress: resolved 1, reused 1").join("\n");
    const content = `${repeated}\n\u001b[2m Test Files \u001b[22m 1 failed | 2 passed (3)\n FAIL  src/a.test.ts > renders\nAssertionError: expected 1 to be 2\n`;

    return Effect.gen(function* () {
      const result = yield* commandResult("command-1");

      expect(result.head).toContain("Progress: resolved 1, reused 1\n[repeated 40 times]\n");
      expect(result.head).not.toContain("reused 1\nProgress");
      expect(result.totalBytes).toBe(Buffer.byteLength(content));
      expect(result.keyLines).toEqual([
        " Test Files  1 failed | 2 passed (3)",
        " FAIL  src/a.test.ts > renders",
        "AssertionError: expected 1 to be 2",
      ]);
    }).pipe(provideCommand, Effect.provide(layer(content)));
  });

  it.effect("pages multibyte output with opaque byte-accurate cursors", () => {
    const content = `${"a".repeat(32 * 1024 - 1)}🙂tail`;

    return Effect.gen(function* () {
      const first = yield* readCommandOutput("command-1", {});
      const second = yield* readCommandOutput("command-1", { cursor: first.nextCursor });
      const rendered = [...first.chunks, ...second.chunks].map(({ content }) => content).join("");

      expect(first.nextCursor).toBeDefined();
      expect(rendered).toBe(content);
      expect(rendered).not.toContain("�");
      expect(second.nextCursor).toBeUndefined();
    }).pipe(provideCommand, Effect.provide(layer(content)));
  });
});
