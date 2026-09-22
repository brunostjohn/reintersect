import { describe, expect, it } from "@effect/vitest";
import { PrismaService } from "@reintersect/database";
import { RedisClientService } from "@reintersect/effect/services";
import { Duration, Effect, Layer, Option } from "effect";
import { CodingRuntimeScheduling } from "#services/codingRuntimeScheduling";
import { ForceReleaseStuckGenerations } from "./forceReleaseStuckGenerations";

const CONVERSATION_ID = "conversation-stuck";
const STREAM_ID = "stream-stuck";

interface ForceReleaseFixtureOptions {
  readonly clearedCount?: number;
}

const forceReleaseFixture = ({ clearedCount = 1 }: ForceReleaseFixtureOptions = {}) => {
  const selections: Array<Record<string, unknown>> = [];
  const conversationUpdates: Array<Record<string, unknown>> = [];
  const queuedMessageUpdates: Array<Record<string, unknown>> = [];
  const taskUpdates: Array<Record<string, unknown>> = [];
  const systemEventDeletes: Array<Record<string, unknown>> = [];
  const interrupted: string[] = [];
  const forceReleased: string[] = [];
  const sandboxStops: string[] = [];
  const continuationSchedules: string[] = [];
  const calls: string[] = [];

  const layer = Layer.mergeAll(
    Layer.succeed(PrismaService, {
      $transaction: (effect: Effect.Effect<unknown>) => effect,
      memberAgentConversation: {
        findMany: (request: Record<string, unknown>) => {
          selections.push(request);

          return Effect.succeed([
            { id: CONVERSATION_ID, ongoingStreamId: STREAM_ID },
            { id: "conversation-released", ongoingStreamId: null },
          ]);
        },
        updateMany: (request: Record<string, unknown>) => {
          conversationUpdates.push(request);
          calls.push("clear");

          return Effect.succeed({ count: clearedCount });
        },
      },
      memberAgentConversationQueuedMessage: {
        updateMany: (request: Record<string, unknown>) => {
          queuedMessageUpdates.push(request);
          calls.push("releaseQueuedClaims");

          return Effect.succeed({ count: 3 });
        },
      },
      memberAgentConversationTask: {
        updateMany: (request: Record<string, unknown>) => {
          taskUpdates.push(request);
          calls.push("releaseContinuationClaims");

          return Effect.succeed({ count: 1 });
        },
      },
      memberAgentConversationSystemEvent: {
        findMany: () => Effect.succeed([{ id: "compaction-orphan", data: { status: "pending" } }]),
        deleteMany: (request: Record<string, unknown>) => {
          systemEventDeletes.push(request);
          calls.push("deleteCompactions");

          return Effect.succeed({ count: 1 });
        },
      },
      memberAgentConversationEvent: {
        deleteMany: () => Effect.succeed({ count: 1 }),
      },
    } as unknown as PrismaService),
    Layer.succeed(RedisClientService, {
      synchronizedFiberInterrupt: (id: string) => ({
        interrupt: Effect.sync(() => {
          interrupted.push(id);
          calls.push("interrupt");
        }),
      }),
      synchronizedMutex: (id: string) => ({
        forceRelease: Effect.sync(() => {
          forceReleased.push(id);
          calls.push("forceRelease");
        }),
        isLocked: Effect.succeed(true),
      }),
    } as unknown as RedisClientService),
    Layer.succeed(CodingRuntimeScheduling, {
      scheduleSandboxStop: (conversationId: string) =>
        Effect.sync(() => {
          sandboxStops.push(conversationId);
          calls.push("scheduleSandboxStop");
        }),
      scheduleContinuations: (conversationId: string) =>
        Effect.sync(() => {
          continuationSchedules.push(conversationId);
          calls.push("scheduleContinuations");
        }),
    } as unknown as typeof CodingRuntimeScheduling.Service),
  );

  return {
    calls,
    continuationSchedules,
    conversationUpdates,
    forceReleased,
    interrupted,
    layer,
    queuedMessageUpdates,
    sandboxStops,
    selections,
    systemEventDeletes,
    taskUpdates,
  };
};

describe("ForceReleaseStuckGenerations", () => {
  it.effect("breaks the mutex of a stuck run and cleans up everything it held", () => {
    const fixture = forceReleaseFixture();

    return Effect.gen(function* () {
      yield* ForceReleaseStuckGenerations.run({}, Option.none());

      expect(fixture.interrupted).toStrictEqual([STREAM_ID]);
      expect(fixture.forceReleased).toStrictEqual([CONVERSATION_ID]);
      expect(fixture.conversationUpdates).toStrictEqual([
        {
          where: { id: CONVERSATION_ID, ongoingStreamId: STREAM_ID },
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
          where: { conversationId: CONVERSATION_ID, status: "Claimed" },
          data: { status: "Pending", claimId: null, claimedAt: null },
        },
      ]);
      expect(fixture.taskUpdates).toStrictEqual([
        {
          where: {
            conversationId: CONVERSATION_ID,
            continuationState: "Claimed",
            continuationClaimedAt: { lt: new Date(0) },
          },
          data: {
            continuationState: "Pending",
            continuationClaimId: null,
            continuationClaimedAt: null,
          },
        },
      ]);
      expect(fixture.systemEventDeletes).toContainEqual({
        where: { id: { in: ["compaction-orphan"] } },
      });
      expect(fixture.sandboxStops).toStrictEqual([CONVERSATION_ID]);
      expect(fixture.continuationSchedules).toStrictEqual([CONVERSATION_ID]);
      expect(fixture.calls).toStrictEqual([
        "clear",
        "interrupt",
        "forceRelease",
        "releaseQueuedClaims",
        "releaseContinuationClaims",
        "deleteCompactions",
        "scheduleSandboxStop",
        "scheduleContinuations",
      ]);
    }).pipe(Effect.provide(fixture.layer));
  });

  it.effect("leaves a run alone when another release already cleared it", () => {
    const fixture = forceReleaseFixture({ clearedCount: 0 });

    return Effect.gen(function* () {
      yield* ForceReleaseStuckGenerations.run({}, Option.none());

      expect(fixture.conversationUpdates).toStrictEqual([
        {
          where: { id: CONVERSATION_ID, ongoingStreamId: STREAM_ID },
          data: {
            ongoingStreamId: null,
            generationRequestedAt: null,
            hasError: true,
            queuePausedAt: new Date(0),
          },
        },
      ]);
      expect(fixture.interrupted).toStrictEqual([]);
      expect(fixture.forceReleased).toStrictEqual([]);
      expect(fixture.queuedMessageUpdates).toStrictEqual([]);
      expect(fixture.taskUpdates).toStrictEqual([]);
      expect(fixture.systemEventDeletes).toStrictEqual([]);
      expect(fixture.sandboxStops).toStrictEqual([]);
    }).pipe(Effect.provide(fixture.layer));
  });

  it.effect("only selects runs older than the stuck generation threshold", () => {
    const fixture = forceReleaseFixture();

    return Effect.gen(function* () {
      yield* ForceReleaseStuckGenerations.run({}, Option.none());

      expect(fixture.selections).toStrictEqual([
        {
          where: {
            ongoingStreamId: { not: null },
            updatedAt: { lt: new Date(-Duration.toMillis(Duration.hours(6))) },
            deletedAt: null,
          },
          select: { id: true, ongoingStreamId: true },
          orderBy: { updatedAt: "asc" },
          take: 100,
        },
      ]);
    }).pipe(Effect.provide(fixture.layer));
  });
});
