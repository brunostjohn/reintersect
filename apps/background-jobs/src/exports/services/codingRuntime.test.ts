import { describe, expect, it } from "@effect/vitest";
import { PrismaService } from "@reintersect/database";
import { Duration, Effect, Layer, Option } from "effect";
import {
  advanceCodingCommandOutput,
  CODING_COMMAND_OUTPUT_BYTE_LIMIT,
  CODING_SANDBOX_RETENTION,
  claimCodingCommandContinuation,
  consumeCodingCommandContinuation,
  markCodingCommandTerminal,
  parkCodingContinuations,
  touchCodingSandboxTurn,
} from "./codingRuntime";

describe("coding runtime persistence", () => {
  it.effect("retains complete redacted command output and advances cursors monotonically", () => {
    const requests: Record<string, unknown>[] = [];
    const chunks: Record<string, unknown>[] = [];
    const layer = Layer.succeed(PrismaService, {
      $transaction: (effect: Effect.Effect<unknown>) => effect,
      memberAgentConversationCodingPreview: { updateMany: () => Effect.succeed({ count: 0 }) },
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
      const complete = `API_KEY=very-secret\n/vercel/sandbox\n${"a".repeat(70 * 1024)}`;

      yield* advanceCodingCommandOutput({
        commandId: "command-1",
        cursor: 3,
        chunks: [
          { cursor: 1, stream: "Stdout", content: complete },
          { cursor: 2, stream: "Stderr", content: "error" },
          {
            cursor: 3,
            stream: "Stdout",
            content: "/vercel/sandbox/repositories/example",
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
      memberAgentConversationCodingPreview: { updateMany: () => Effect.succeed({ count: 0 }) },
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

  it.effect("allows only one continuation claim and consumes that exact claim", () => {
    const state = { continuation: "Pending", claimId: null as string | null };
    const layer = Layer.succeed(PrismaService, {
      memberAgentConversationCodingPreview: { updateMany: () => Effect.succeed({ count: 0 }) },
      memberAgentConversationCodingCommand: {
        updateMany: ({
          where,
          data,
        }: {
          where: Record<string, unknown>;
          data: Record<string, unknown>;
        }) =>
          Effect.sync(() => {
            if (where.continuationState !== state.continuation) return { count: 0 };
            if (where.continuationClaimId && where.continuationClaimId !== state.claimId) {
              return { count: 0 };
            }

            state.continuation = data.continuationState as string;
            state.claimId =
              (data.continuationClaimId as string | null | undefined) ?? state.claimId;

            return { count: 1 };
          }),
        findUniqueOrThrow: () =>
          Effect.succeed({ id: "command-1", sandbox: { conversationId: "conversation-1" } }),
      },
    } as unknown as PrismaService);

    return Effect.gen(function* () {
      const first = yield* claimCodingCommandContinuation("command-1", "claim-1");
      const second = yield* claimCodingCommandContinuation("command-1", "claim-2");
      const wrongConsume = yield* consumeCodingCommandContinuation("command-1", "claim-2");
      const consumed = yield* consumeCodingCommandContinuation("command-1", "claim-1");

      expect(Option.map(first, ({ conversationId }) => conversationId)).toStrictEqual(
        Option.some("conversation-1"),
      );
      expect(Option.isNone(second)).toBe(true);
      expect(wrongConsume).toBe(false);
      expect(consumed).toBe(true);
      expect(state.continuation).toBe("Consumed");
    }).pipe(Effect.provide(layer));
  });

  it.effect("persists one trusted completion event with the terminal transition", () => {
    const systemEvents: Record<string, unknown>[] = [];
    const conversationUpdates: Record<string, unknown>[] = [];
    const layer = Layer.succeed(PrismaService, {
      $transaction: (effect: Effect.Effect<unknown>) => effect,
      memberAgentConversationCodingPreview: { updateMany: () => Effect.succeed({ count: 0 }) },
      memberAgentConversationCodingCommand: {
        updateMany: ({ where }: { where: { continuationState: string } }) =>
          Effect.succeed({ count: where.continuationState === "AwaitingCompletion" ? 1 : 0 }),
        findUniqueOrThrow: () =>
          Effect.succeed({ id: "command-1", sandbox: { conversationId: "conversation-1" } }),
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
      memberAgentConversation: {
        update: ({ data }: { data: Record<string, unknown> }) => {
          conversationUpdates.push(data);

          return Effect.succeed({});
        },
      },
      memberAgentConversationCodingCommandEnvironment: {
        deleteMany: () => Effect.succeed({ count: 1 }),
      },
    } as unknown as PrismaService);

    return Effect.gen(function* () {
      const transitioned = yield* markCodingCommandTerminal({
        commandId: "command-1",
        state: "Completed",
        exitCode: 0,
      });

      expect(transitioned).toBe(true);
      expect(systemEvents).toContainEqual(
        expect.objectContaining({
          conversationId: "conversation-1",
          kind: "coding-command-completed",
        }),
      );
      expect(conversationUpdates).toStrictEqual([{ eventCount: { increment: 1 } }]);
    }).pipe(Effect.provide(layer));
  });

  it.effect("parks only pending continuations for a conversation", () => {
    const updates: Array<Record<string, unknown>> = [];
    const layer = Layer.succeed(PrismaService, {
      memberAgentConversationCodingPreview: { updateMany: () => Effect.succeed({ count: 0 }) },
      memberAgentConversationCodingCommand: {
        updateMany: (request: Record<string, unknown>) => {
          updates.push(request);

          return Effect.succeed({ count: 2 });
        },
      },
    } as unknown as PrismaService);

    return Effect.gen(function* () {
      yield* parkCodingContinuations("conversation-1");

      expect(updates).toStrictEqual([
        {
          where: {
            sandbox: { conversationId: "conversation-1" },
            continuationState: "Pending",
          },
          data: { continuationState: "Disabled" },
        },
      ]);
    }).pipe(Effect.provide(layer));
  });
});
