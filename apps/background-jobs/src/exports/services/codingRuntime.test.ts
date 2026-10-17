import { describe, expect, it } from "@effect/vitest";
import { PrismaService } from "@reintersect/database";
import { Duration, Effect, Layer } from "effect";
import {
  advanceCodingCommandOutput,
  CODING_COMMAND_OUTPUT_BYTE_LIMIT,
  CODING_SANDBOX_RETENTION,
  markCodingCommandTerminal,
  touchCodingSandboxTurn,
} from "./codingRuntime";

const linkedTaskFixture = () => {
  const taskUpdates: Record<string, unknown>[] = [];
  const systemEvents: Record<string, unknown>[] = [];
  const conversationUpdates: Record<string, unknown>[] = [];
  const layer = Layer.succeed(PrismaService, {
    $transaction: (effect: Effect.Effect<unknown>) => effect,
    memberAgentConversationCodingCommand: {
      updateMany: () => Effect.succeed({ count: 1 }),
      findUniqueOrThrow: () =>
        Effect.succeed({ firstDiagnostic: "error: build failed", task: { id: "task-1" } }),
    },
    memberAgentConversationTask: {
      updateMany: (request: Record<string, unknown>) => {
        taskUpdates.push(request);

        return Effect.succeed({ count: 1 });
      },
      update: (request: Record<string, unknown>) => {
        taskUpdates.push(request);

        return Effect.succeed({});
      },
      findUniqueOrThrow: () =>
        Effect.succeed({
          id: "task-1",
          conversationId: "conversation-1",
          kind: "Command",
          description: "pnpm build",
          state: "Failed",
          summary: "Command exited with code 1.",
          continuationState: "AwaitingCompletion",
        }),
    },
    memberAgentConversationEvent: {
      findFirst: () => Effect.succeed(null),
      create: () => Effect.succeed({}),
    },
    memberAgentConversationSystemEvent: {
      create: ({ data }: { data: Record<string, unknown> }) => {
        systemEvents.push(data);

        return Effect.succeed({ id: "system-event-1" });
      },
    },
    $queryRaw: () => Effect.succeed([{ created: 0 }]),
    memberAgentConversationState: {
      updateMany: ({ data }: { data: Record<string, unknown> }) => {
        conversationUpdates.push(data);

        return Effect.succeed({ count: 1 });
      },
    },
    memberAgentConversationCodingCommandEnvironment: {
      deleteMany: () => Effect.succeed({ count: 1 }),
    },
  } as unknown as PrismaService);

  return { conversationUpdates, layer, systemEvents, taskUpdates };
};

describe("coding runtime persistence", () => {
  it.effect("retains complete redacted command output and advances cursors monotonically", () => {
    const requests: Record<string, unknown>[] = [];
    const chunks: Record<string, unknown>[] = [];
    const layer = Layer.succeed(PrismaService, {
      $transaction: (effect: Effect.Effect<unknown>) => effect,
      memberAgentConversationCodingCommand: {
        findUnique: () =>
          Effect.succeed({
            outputBytes: 0,
            outputLines: 0,
            outputEndsWithNewline: true,
            firstDiagnostic: null,
          }),
        updateMany: (request: Record<string, unknown>) => {
          requests.push(request);

          return Effect.succeed({ count: 1 });
        },
      },
      memberAgentConversationCodingCommandOutputChunk: {
        createMany: ({ data }: { data: Record<string, unknown>[] }) => {
          chunks.push(...data);

          return Effect.succeed({ count: data.length });
        },
      },
    } as unknown as PrismaService);

    return Effect.gen(function* () {
      const complete = `API_KEY=very-secret\n/reintersect/sandbox\n${"a".repeat(70 * 1024)}`;

      yield* advanceCodingCommandOutput({
        commandId: "command-1",
        cursor: 3,
        chunks: [
          { cursor: 1, stream: "Stdout", content: complete },
          { cursor: 2, stream: "Stderr", content: "error" },
          {
            cursor: 3,
            stream: "Stdout",
            content: "/reintersect/sandbox/repositories/example",
          },
        ],
        sensitiveValues: ["error"],
      });

      const request = requests[0] as {
        where: { outputCursor: { lt: number } };
        data: { outputBytes: number; outputLines: number };
      };

      expect(request.where.outputCursor).toStrictEqual({ lt: 3 });
      expect(chunks[0]?.content).toBe(
        `API_KEY=[Redacted]\n/reintersect/sandbox\n${"a".repeat(70 * 1024)}`,
      );
      expect(chunks[0]?.content).not.toContain("very-secret");
      expect(chunks[1]?.content).toBe("[Redacted]");
      expect(chunks[2]?.content).toBe("/reintersect/sandbox/repositories/example");
      expect(request.data.outputBytes).toBeGreaterThan(70 * 1024);
      expect(request.data.outputLines).toBe(3);
    }).pipe(Effect.provide(layer));
  });

  it.effect("reports the explicit output ceiling without deleting retained chunks", () => {
    const chunks: Record<string, unknown>[] = [];
    const layer = Layer.succeed(PrismaService, {
      $transaction: (effect: Effect.Effect<unknown>) => effect,
      memberAgentConversationCodingCommand: {
        findUnique: () =>
          Effect.succeed({
            outputBytes: CODING_COMMAND_OUTPUT_BYTE_LIMIT,
            outputLines: 1,
            outputEndsWithNewline: false,
            firstDiagnostic: null,
          }),
        updateMany: () => Effect.succeed({ count: 1 }),
      },
      memberAgentConversationCodingCommandOutputChunk: {
        createMany: ({ data }: { data: Record<string, unknown>[] }) => {
          chunks.push(...data);
          return Effect.succeed({ count: data.length });
        },
      },
    } as unknown as PrismaService);

    return Effect.gen(function* () {
      const result = yield* advanceCodingCommandOutput({
        commandId: "command-limit",
        cursor: 1,
        chunks: [{ cursor: 1, stream: "Stdout", content: "x" }],
      });

      expect(result).toStrictEqual({ advanced: true, limitExceeded: true });
      expect(chunks).toHaveLength(1);
    }).pipe(Effect.provide(layer));
  });

  it.effect("refreshes the sandbox lease and advances its revision", () => {
    const requests: Record<string, unknown>[] = [];
    const layer = Layer.succeed(PrismaService, {
      memberAgentConversationCodingSandbox: {
        upsert: (request: Record<string, unknown>) => {
          requests.push(request);

          return Effect.succeed({ id: "sandbox-row" });
        },
      },
    } as unknown as PrismaService);

    return Effect.gen(function* () {
      yield* touchCodingSandboxTurn({ conversationId: "conversation-1" });

      const request = requests[0] as {
        create: { expiresAt: Date; lastTurnAt: Date };
        update: { lifecycleRevision: { increment: number } };
      };

      expect(request.update.lifecycleRevision).toStrictEqual({ increment: 1 });
      expect(request.create.expiresAt.getTime() - request.create.lastTurnAt.getTime()).toBe(
        Duration.toMillis(CODING_SANDBOX_RETENTION),
      );
    }).pipe(Effect.provide(layer));
  });

  it.effect("keeps the retention deadline when a wake touches the sandbox", () => {
    const requests: Record<string, unknown>[] = [];
    const layer = Layer.succeed(PrismaService, {
      memberAgentConversationCodingSandbox: {
        upsert: (request: Record<string, unknown>) => {
          requests.push(request);

          return Effect.succeed({ id: "sandbox-row" });
        },
      },
    } as unknown as PrismaService);

    return Effect.gen(function* () {
      yield* touchCodingSandboxTurn({ conversationId: "conversation-1", retention: "keep" });

      const request = requests[0] as {
        update: { expiresAt: unknown; lastTurnAt: Date; lifecycleRevision: { increment: number } };
      };

      expect(request.update.lifecycleRevision).toStrictEqual({ increment: 1 });
      expect(request.update.lastTurnAt).toBeInstanceOf(Date);
      expect(request.update.expiresAt).toBeUndefined();
    }).pipe(Effect.provide(layer));
  });

  it.effect("settles the linked task instead of writing a command completion event", () => {
    const fixture = linkedTaskFixture();

    return Effect.gen(function* () {
      const transitioned = yield* markCodingCommandTerminal({
        commandId: "command-1",
        state: "Failed",
        exitCode: 1,
      });

      expect(transitioned).toBe(true);
      expect(fixture.taskUpdates[0]).toMatchObject({
        where: { id: "task-1", state: "Running" },
        data: {
          state: "Failed",
          summary:
            "Command exited with code 1. First diagnostic: error: build failed. Use CheckCommand or ReadCommandOutput with the command id for the full output.",
        },
      });
      expect(fixture.systemEvents).toStrictEqual([
        {
          conversationId: "conversation-1",
          kind: "agent-task-completed",
          data: {
            taskId: "task-1",
            summary:
              "Task task-1 (command: pnpm build) finished with state Failed.\nCommand exited with code 1.",
          },
        },
      ]);
      expect(fixture.conversationUpdates).toStrictEqual([{ eventCount: { increment: 1 } }]);
    }).pipe(Effect.provide(fixture.layer));
  });

  it.effect("collapses a timed-out command without an exit code onto a failed task", () => {
    const fixture = linkedTaskFixture();

    return Effect.gen(function* () {
      yield* markCodingCommandTerminal({ commandId: "command-1", state: "TimedOut" });

      expect(fixture.taskUpdates[0]).toMatchObject({
        data: {
          state: "Failed",
          summary:
            "Command finished with state TimedOut. First diagnostic: error: build failed. Use CheckCommand or ReadCommandOutput with the command id for the full output.",
        },
      });
    }).pipe(Effect.provide(fixture.layer));
  });

  it.effect("leaves a command without a task untouched beyond its own transition", () => {
    const layer = Layer.succeed(PrismaService, {
      $transaction: (effect: Effect.Effect<unknown>) => effect,
      memberAgentConversationCodingCommand: {
        updateMany: () => Effect.succeed({ count: 0 }),
      },
    } as unknown as PrismaService);

    return Effect.gen(function* () {
      const transitioned = yield* markCodingCommandTerminal({
        commandId: "command-1",
        state: "Completed",
        exitCode: 0,
      });

      expect(transitioned).toBe(false);
    }).pipe(Effect.provide(layer));
  });
});
