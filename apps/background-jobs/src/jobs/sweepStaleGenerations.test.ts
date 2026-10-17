import { describe, expect, it } from "@effect/vitest";
import { PrismaService } from "@reintersect/database";
import { RedisClientService } from "@reintersect/effect/services/redis";
import { Duration, Effect, Layer, Option } from "effect";
import { SweepStaleGenerations } from "./sweepStaleGenerations";

const DEAD_CONVERSATION_ID = "conversation-dead";
const LIVE_CONVERSATION_ID = "conversation-live";

const LEGACY_LIFECYCLE = {
  legacyOngoingStreamId: null,
  legacyGenerationRequestedAt: null,
  legacyGenerationRequestedById: null,
  legacyHasError: false,
  legacyQueuePausedAt: null,
  legacyEventCount: 0,
  legacyMessageCount: 0,
  legacyTodos: null,
  legacyTodoListVersion: null,
  legacyTodoListCompletedAt: null,
};

const sweepFixture = () => {
  const selections: Array<Record<string, unknown>> = [];
  const conversationUpdates: Array<Record<string, unknown>> = [];
  const queuedMessageUpdates: Array<Record<string, unknown>> = [];

  const layer = Layer.mergeAll(
    Layer.succeed(PrismaService, {
      $queryRaw: () => Effect.succeed([{ created: 0 }]),
      memberAgentConversation: {
        findUnique: ({ where }: { where: { id: string } }) =>
          Effect.succeed({ ...LEGACY_LIFECYCLE, state: { ongoingStreamId: `stream-${where.id}` } }),
      },
      memberAgentConversationState: {
        findMany: (request: Record<string, unknown>) => {
          selections.push(request);

          return Effect.succeed([{ id: DEAD_CONVERSATION_ID }, { id: LIVE_CONVERSATION_ID }]);
        },
        updateMany: (request: Record<string, unknown>) => {
          conversationUpdates.push(request);

          return Effect.succeed({ count: 1 });
        },
      },
      memberAgentConversationQueuedMessage: {
        updateMany: (request: Record<string, unknown>) => {
          queuedMessageUpdates.push(request);

          return Effect.succeed({ count: 2 });
        },
      },
    } as unknown as PrismaService),
    Layer.succeed(RedisClientService, {
      synchronizedMutex: (id: string) => ({
        isLocked: Effect.succeed(id === LIVE_CONVERSATION_ID),
      }),
    } as unknown as RedisClientService),
  );

  return { conversationUpdates, layer, queuedMessageUpdates, selections };
};

describe("SweepStaleGenerations", () => {
  it.effect("clears a stale run whose mutex is free and leaves a held one alone", () => {
    const fixture = sweepFixture();

    return Effect.gen(function* () {
      yield* SweepStaleGenerations.run({}, Option.none());

      expect(fixture.conversationUpdates).toStrictEqual([
        {
          where: { id: DEAD_CONVERSATION_ID, ongoingStreamId: `stream-${DEAD_CONVERSATION_ID}` },
          data: {
            ongoingStreamId: null,
            generationRequestedAt: null,
            hasError: true,
            queuePausedAt: new Date(0),
          },
        },
      ]);
      expect(fixture.queuedMessageUpdates).toStrictEqual([
        {
          where: {
            conversationId: DEAD_CONVERSATION_ID,
            status: "Claimed",
            claimId: {
              in: [
                `stream-${DEAD_CONVERSATION_ID}`,
                `stream-${DEAD_CONVERSATION_ID}-inject`,
                `stream-${DEAD_CONVERSATION_ID}-context`,
              ],
            },
          },
          data: { status: "Pending", claimId: null, claimedAt: null },
        },
      ]);
    }).pipe(Effect.provide(fixture.layer));
  });

  it.effect("only selects runs older than the stale generation timeout", () => {
    const fixture = sweepFixture();

    return Effect.gen(function* () {
      yield* SweepStaleGenerations.run({}, Option.none());

      expect(fixture.selections).toStrictEqual([
        {
          where: {
            ongoingStreamId: { not: null },
            conversation: { deletedAt: null },
            updatedAt: { lt: new Date(-Duration.toMillis(Duration.minutes(10))) },
          },
          select: { id: true },
          orderBy: { updatedAt: "asc" },
          take: 100,
        },
      ]);
    }).pipe(Effect.provide(fixture.layer));
  });
});
