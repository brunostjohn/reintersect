import { describe, expect, it } from "@effect/vitest";
import { PrismaService } from "@reintersect/database";
import { Effect, Layer } from "effect";
import { continuationHasNewContext, skipContinuation } from "./runGenerationContinuation";

interface ContextFixtureOptions {
  readonly newestEvent?: { readonly assistantMessageId: string | null } | null;
}

const contextFixture = (options: ContextFixtureOptions = {}) => {
  const queries: Array<Record<string, unknown>> = [];
  const conversationUpdates: Array<Record<string, unknown>> = [];
  const taskUpdates: Array<Record<string, unknown>> = [];
  const newestEvent =
    options.newestEvent === undefined ? { assistantMessageId: "message-5" } : options.newestEvent;
  const layer = Layer.succeed(PrismaService, {
    memberAgentConversationEvent: {
      findFirst: (request: Record<string, unknown>) =>
        Effect.sync(() => {
          queries.push(request);

          return newestEvent;
        }),
    },
    $queryRaw: () => Effect.succeed([{ created: 0 }]),
    memberAgentConversationState: {
      updateMany: (request: Record<string, unknown>) =>
        Effect.sync(() => {
          conversationUpdates.push(request);

          return { count: 1 };
        }),
    },
    memberAgentConversationTask: {
      updateMany: (request: Record<string, unknown>) =>
        Effect.sync(() => {
          taskUpdates.push(request);

          return { count: 1 };
        }),
    },
  } as unknown as PrismaService);

  return { conversationUpdates, layer, queries, taskUpdates };
};

describe("continuationHasNewContext", () => {
  it.effect("treats a conversation without any event as new context", () => {
    const fixture = contextFixture({ newestEvent: null });

    return Effect.gen(function* () {
      expect(yield* continuationHasNewContext("conversation-1")).toBe(true);
      expect(fixture.queries).toHaveLength(1);
    }).pipe(Effect.provide(fixture.layer));
  });

  it.effect("reports no new context when the newest event is the assistant reply", () => {
    const fixture = contextFixture();

    return Effect.gen(function* () {
      expect(yield* continuationHasNewContext("conversation-1")).toBe(false);
      expect(fixture.queries[0]).toMatchObject({
        where: {
          conversationId: "conversation-1",
          OR: [
            { assistantMessageId: { not: null } },
            { userMessageId: { not: null } },
            { systemEvent: { kind: { notIn: ["compaction"] } } },
          ],
        },
        orderBy: { sortPath: "desc" },
      });
    }).pipe(Effect.provide(fixture.layer));
  });

  it.effect("reports new context when an event lands after the last reply", () => {
    const fixture = contextFixture({ newestEvent: { assistantMessageId: null } });

    return Effect.gen(function* () {
      expect(yield* continuationHasNewContext("conversation-1")).toBe(true);
    }).pipe(Effect.provide(fixture.layer));
  });
});

describe("skipContinuation", () => {
  it.effect("clears only the generation request the continuation itself wrote", () => {
    const fixture = contextFixture();
    const requestedAt = new Date("2026-09-21T10:15:41.000Z");

    return Effect.gen(function* () {
      yield* skipContinuation({
        chatId: "conversation-1",
        streamId: "stream-1",
        taskIds: ["task-1", "task-2"],
        requestedAt,
        requestedById: "member-1",
      });

      expect(fixture.taskUpdates[0]).toMatchObject({
        where: {
          id: { in: ["task-1", "task-2"] },
          continuationState: "Claimed",
          continuationClaimId: "stream-1",
        },
        data: { continuationState: "Consumed" },
      });
      expect(fixture.conversationUpdates).toStrictEqual([
        {
          where: {
            id: "conversation-1",
            ongoingStreamId: null,
            generationRequestedAt: requestedAt,
            generationRequestedById: "member-1",
          },
          data: { generationRequestedAt: null, generationRequestedById: null },
        },
      ]);
    }).pipe(Effect.provide(fixture.layer));
  });

  it.effect("leaves the generation request alone when the claim time is unknown", () => {
    const fixture = contextFixture();

    return Effect.gen(function* () {
      yield* skipContinuation({
        chatId: "conversation-1",
        streamId: "stream-1",
        taskIds: ["task-1"],
        requestedAt: undefined,
        requestedById: "member-1",
      });

      expect(fixture.taskUpdates).toHaveLength(1);
      expect(fixture.conversationUpdates).toStrictEqual([]);
    }).pipe(Effect.provide(fixture.layer));
  });
});
