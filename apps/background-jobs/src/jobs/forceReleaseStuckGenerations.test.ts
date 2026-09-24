import type { ResumeGenerationOptions } from "#services/generationScheduling";
import { describe, expect, it } from "@effect/vitest";
import { ModelProvider, PrismaService } from "@reintersect/database";
import { MutexLockAlreadyHeldError } from "@reintersect/effect/errors";
import { RedisClientService } from "@reintersect/effect/services";
import { Duration, Effect, Layer, Option } from "effect";
import { CodingRuntimeScheduling } from "#services/codingRuntimeScheduling";
import { GenerationScheduler } from "#services/generationScheduling";
import { ForceReleaseStuckGenerations } from "./forceReleaseStuckGenerations";

const CONVERSATION_ID = "conversation-stuck";
const STREAM_ID = "stream-stuck";
const ASSISTANT_MESSAGE_ID = "assistant-message-stuck";
const OWNER_MEMBER_ID = "member-owner";
const REQUESTER_MEMBER_ID = "member-requester";
const MODEL_ID = "gpt-5.5";

const HEARTBEAT_KEY = `generation:heartbeat:${CONVERSATION_ID}:${STREAM_ID}`;

const partialMessage = (metadata: Record<string, unknown>) => ({
  id: ASSISTANT_MESSAGE_ID,
  role: "assistant",
  parts: [
    { type: "step-start", startedAt: 0 },
    { type: "reasoning", text: "Halfway through" },
  ],
  metadata,
});

interface ForceReleaseFixtureOptions {
  readonly clearedCount?: number;
  readonly heartbeatAlive?: boolean;
  readonly lockHeld?: boolean;
  readonly reply?: Record<string, unknown> | null;
  readonly updatedAt?: Date;
}

const forceReleaseFixture = ({
  clearedCount = 1,
  heartbeatAlive = false,
  lockHeld = false,
  reply = partialMessage({ timing: { startedAt: 0, steps: [] }, traceId: STREAM_ID }),
  updatedAt = new Date(0),
}: ForceReleaseFixtureOptions = {}) => {
  const selections: Array<Record<string, unknown>> = [];
  const conversationUpdates: Array<Record<string, unknown>> = [];
  const conversationWrites: Array<Record<string, unknown>> = [];
  const assistantMessageUpdates: Array<Record<string, unknown>> = [];
  const queuedMessageUpdates: Array<Record<string, unknown>> = [];
  const taskUpdates: Array<Record<string, unknown>> = [];
  const systemEventDeletes: Array<Record<string, unknown>> = [];
  const heartbeatReads: string[] = [];
  const interrupted: string[] = [];
  const forceReleased: string[] = [];
  const passedLocks: string[] = [];
  const resumed: ResumeGenerationOptions[] = [];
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
            { id: CONVERSATION_ID, ongoingStreamId: STREAM_ID, updatedAt },
            { id: "conversation-released", ongoingStreamId: null, updatedAt },
          ]);
        },
        findUnique: () =>
          Effect.succeed({
            deletedAt: null,
            generationRequestedById: REQUESTER_MEMBER_ID,
            memberId: OWNER_MEMBER_ID,
            modelId: MODEL_ID,
            modelProvider: ModelProvider.OpenAICodex,
            reasoningEffort: null,
          }),
        update: (request: Record<string, unknown>) => {
          conversationWrites.push(request);
          calls.push("stageRequest");

          return Effect.succeed({ id: CONVERSATION_ID });
        },
        updateMany: (request: Record<string, unknown>) => {
          conversationUpdates.push(request);
          calls.push("clear");

          return Effect.succeed({ count: clearedCount });
        },
      },
      memberAgentConversationAssistantMessage: {
        update: (request: Record<string, unknown>) => {
          assistantMessageUpdates.push(request);
          calls.push("markResumed");

          return Effect.succeed({ id: ASSISTANT_MESSAGE_ID });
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
        findFirst: () =>
          Effect.succeed(
            reply === null
              ? null
              : {
                  assistantMessage: {
                    id: ASSISTANT_MESSAGE_ID,
                    message: reply,
                    modelId: MODEL_ID,
                    modelProvider: ModelProvider.OpenAICodex,
                    reasoningEffort: null,
                    triggeredById: OWNER_MEMBER_ID,
                  },
                },
          ),
      },
    } as unknown as PrismaService),
    Layer.succeed(RedisClientService, {
      has: (key: string) =>
        Effect.sync(() => {
          heartbeatReads.push(key);

          return heartbeatAlive;
        }),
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
        passLock: (unlockId: string) =>
          Effect.sync(() => {
            passedLocks.push(unlockId);
            calls.push("passLock");
          }),
        unlock: Effect.void,
        unsafeLock: lockHeld
          ? Effect.fail(new MutexLockAlreadyHeldError({ id, message: "held" }))
          : Effect.sync(() => {
              calls.push("lock");
            }),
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
    Layer.succeed(GenerationScheduler, {
      scheduleGeneration: () => Effect.void,
      resumeGeneration: (options: ResumeGenerationOptions) =>
        Effect.sync(() => {
          resumed.push(options);
          calls.push("resume");
        }),
    }),
  );

  return {
    assistantMessageUpdates,
    calls,
    continuationSchedules,
    conversationUpdates,
    conversationWrites,
    forceReleased,
    heartbeatReads,
    interrupted,
    layer,
    passedLocks,
    queuedMessageUpdates,
    resumed,
    sandboxStops,
    selections,
    systemEventDeletes,
    taskUpdates,
  };
};

describe("ForceReleaseStuckGenerations", () => {
  it.effect("leaves a run alone while its heartbeat is still beating", () => {
    const fixture = forceReleaseFixture({ heartbeatAlive: true });

    return Effect.gen(function* () {
      yield* ForceReleaseStuckGenerations.run({}, Option.none());

      expect(fixture.heartbeatReads).toStrictEqual([HEARTBEAT_KEY]);
      expect(fixture.conversationUpdates).toStrictEqual([]);
      expect(fixture.interrupted).toStrictEqual([]);
      expect(fixture.resumed).toStrictEqual([]);
      expect(fixture.calls).toStrictEqual([]);
    }).pipe(Effect.provide(fixture.layer));
  });

  it.effect("selects every ongoing run and reads one heartbeat per live stream", () => {
    const fixture = forceReleaseFixture({ heartbeatAlive: true });

    return Effect.gen(function* () {
      yield* ForceReleaseStuckGenerations.run({}, Option.none());

      expect(fixture.selections).toStrictEqual([
        {
          where: { ongoingStreamId: { not: null }, deletedAt: null },
          select: { id: true, ongoingStreamId: true, updatedAt: true },
          orderBy: { updatedAt: "asc" },
          take: 100,
        },
      ]);
    }).pipe(Effect.provide(fixture.layer));
  });

  it.effect("releases a dead run, cleans up its claims, and resumes the partial reply once", () => {
    const fixture = forceReleaseFixture();

    return Effect.gen(function* () {
      yield* ForceReleaseStuckGenerations.run({}, Option.none());

      expect(fixture.conversationUpdates).toStrictEqual([
        {
          where: { id: CONVERSATION_ID, ongoingStreamId: STREAM_ID },
          data: { ongoingStreamId: null, generationRequestedAt: null },
        },
      ]);
      expect(fixture.interrupted).toStrictEqual([STREAM_ID]);
      expect(fixture.forceReleased).toStrictEqual([CONVERSATION_ID]);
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

      expect(fixture.assistantMessageUpdates).toStrictEqual([
        {
          select: { id: true },
          where: { id: ASSISTANT_MESSAGE_ID, conversationId: CONVERSATION_ID },
          data: {
            message: partialMessage({
              timing: { startedAt: 0, steps: [] },
              traceId: STREAM_ID,
              recovery: { resumedFromStreamId: STREAM_ID, at: 0 },
            }),
          },
        },
      ]);
      expect(fixture.conversationWrites).toStrictEqual([
        {
          select: { id: true },
          where: { id: CONVERSATION_ID },
          data: {
            generationRequestedAt: new Date(0),
            generationRequestedById: REQUESTER_MEMBER_ID,
            hasError: false,
          },
        },
      ]);

      expect(fixture.resumed).toHaveLength(1);
      expect(fixture.resumed[0]).toMatchObject({
        chatId: CONVERSATION_ID,
        memberId: REQUESTER_MEMBER_ID,
        modelId: MODEL_ID,
        modelProvider: ModelProvider.OpenAICodex,
        reasoningEffort: undefined,
      });
      expect(fixture.resumed[0]?.streamId).not.toBe(STREAM_ID);
      expect(fixture.passedLocks).toStrictEqual([fixture.resumed[0]?.unlockId]);

      expect(fixture.sandboxStops).toStrictEqual([]);
      expect(fixture.continuationSchedules).toStrictEqual([]);
      expect(fixture.calls).toStrictEqual([
        "clear",
        "interrupt",
        "forceRelease",
        "releaseQueuedClaims",
        "releaseContinuationClaims",
        "deleteCompactions",
        "lock",
        "markResumed",
        "passLock",
        "stageRequest",
        "resume",
      ]);
    }).pipe(Effect.provide(fixture.layer));
  });

  it.effect("gives a reply that was already auto-resumed the error card instead", () => {
    const fixture = forceReleaseFixture({
      reply: partialMessage({
        timing: { startedAt: 0, steps: [] },
        traceId: STREAM_ID,
        recovery: { resumedFromStreamId: "stream-earlier", at: 0 },
      }),
    });

    return Effect.gen(function* () {
      yield* ForceReleaseStuckGenerations.run({}, Option.none());

      expect(fixture.resumed).toStrictEqual([]);
      expect(fixture.assistantMessageUpdates).toStrictEqual([]);
      expect(fixture.conversationUpdates).toStrictEqual([
        {
          where: { id: CONVERSATION_ID, ongoingStreamId: STREAM_ID },
          data: { ongoingStreamId: null, generationRequestedAt: null },
        },
        {
          where: { id: CONVERSATION_ID, ongoingStreamId: null },
          data: { hasError: true, queuePausedAt: new Date(0) },
        },
      ]);
      expect(fixture.sandboxStops).toStrictEqual([CONVERSATION_ID]);
      expect(fixture.continuationSchedules).toStrictEqual([CONVERSATION_ID]);
    }).pipe(Effect.provide(fixture.layer));
  });

  it.effect("gives a finished reply the error card without resuming it", () => {
    const fixture = forceReleaseFixture({
      reply: partialMessage({ timing: { startedAt: 0, finishedAt: 10, steps: [] } }),
    });

    return Effect.gen(function* () {
      yield* ForceReleaseStuckGenerations.run({}, Option.none());

      expect(fixture.resumed).toStrictEqual([]);
      expect(fixture.conversationUpdates).toHaveLength(2);
      expect(fixture.conversationUpdates[1]).toStrictEqual({
        where: { id: CONVERSATION_ID, ongoingStreamId: null },
        data: { hasError: true, queuePausedAt: new Date(0) },
      });
    }).pipe(Effect.provide(fixture.layer));
  });

  it.effect("gives a conversation with no reply to continue the error card", () => {
    const fixture = forceReleaseFixture({ reply: null });

    return Effect.gen(function* () {
      yield* ForceReleaseStuckGenerations.run({}, Option.none());

      expect(fixture.resumed).toStrictEqual([]);
      expect(fixture.conversationUpdates[1]).toStrictEqual({
        where: { id: CONVERSATION_ID, ongoingStreamId: null },
        data: { hasError: true, queuePausedAt: new Date(0) },
      });
    }).pipe(Effect.provide(fixture.layer));
  });

  it.effect("still reaps a run whose heartbeat outlived the six hour cutoff", () => {
    const fixture = forceReleaseFixture({
      heartbeatAlive: true,
      updatedAt: new Date(-Duration.toMillis(Duration.hours(7))),
    });

    return Effect.gen(function* () {
      yield* ForceReleaseStuckGenerations.run({}, Option.none());

      expect(fixture.heartbeatReads).toStrictEqual([]);
      expect(fixture.conversationUpdates[0]).toStrictEqual({
        where: { id: CONVERSATION_ID, ongoingStreamId: STREAM_ID },
        data: { ongoingStreamId: null, generationRequestedAt: null },
      });
      expect(fixture.resumed).toHaveLength(1);
    }).pipe(Effect.provide(fixture.layer));
  });

  it.effect("leaves a run alone when another release already cleared it", () => {
    const fixture = forceReleaseFixture({ clearedCount: 0 });

    return Effect.gen(function* () {
      yield* ForceReleaseStuckGenerations.run({}, Option.none());

      expect(fixture.conversationUpdates).toStrictEqual([
        {
          where: { id: CONVERSATION_ID, ongoingStreamId: STREAM_ID },
          data: { ongoingStreamId: null, generationRequestedAt: null },
        },
      ]);
      expect(fixture.interrupted).toStrictEqual([]);
      expect(fixture.forceReleased).toStrictEqual([]);
      expect(fixture.queuedMessageUpdates).toStrictEqual([]);
      expect(fixture.taskUpdates).toStrictEqual([]);
      expect(fixture.systemEventDeletes).toStrictEqual([]);
      expect(fixture.resumed).toStrictEqual([]);
      expect(fixture.sandboxStops).toStrictEqual([]);
    }).pipe(Effect.provide(fixture.layer));
  });

  it.effect("skips the resume when a fresh run already holds the conversation lock", () => {
    const fixture = forceReleaseFixture({ lockHeld: true });

    return Effect.gen(function* () {
      yield* ForceReleaseStuckGenerations.run({}, Option.none());

      expect(fixture.resumed).toStrictEqual([]);
      expect(fixture.assistantMessageUpdates).toStrictEqual([]);
      expect(fixture.conversationUpdates[1]).toStrictEqual({
        where: { id: CONVERSATION_ID, ongoingStreamId: null },
        data: { hasError: true, queuePausedAt: new Date(0) },
      });
    }).pipe(Effect.provide(fixture.layer));
  });
});
