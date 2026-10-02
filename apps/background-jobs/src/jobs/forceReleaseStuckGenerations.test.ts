import type { AgentUIMessage } from "#exports/ai/index";
import type { ResumeGenerationOptions } from "#services/generationScheduling";
import { describe, expect, it } from "@effect/vitest";
import {
  BRUNO_MEMBER_ID,
  ModelProvider,
  PrismaConnectionError,
  PrismaService,
  REINTERSECT_ORG_ID,
} from "@reintersect/database";
import { Prisma } from "@reintersect/database/generatedClient";
import { MutexLockAlreadyHeldError } from "@reintersect/effect/errors";
import { RedisClientService, VercelSandbox } from "@reintersect/effect/services";
import { createAllDbsLayer } from "@reintersect/zero/test";
import { Array, Duration, Effect, Layer, Option } from "effect";
import { insertAssistantPlaceholder } from "#ai/persistAssistantResponse";
import { makeTranscriptWriter } from "#ai/transcript/index";
import { CodingRuntimeScheduling } from "#services/codingRuntimeScheduling";
import { GenerationScheduler } from "#services/generationScheduling";
import { HarnessSessions } from "#services/harnessSessions";
import { ForceReleaseStuckGenerations } from "./forceReleaseStuckGenerations";

const CONVERSATION_ID = "conversation-stuck";
const STREAM_ID = "stream-stuck";
const ASSISTANT_MESSAGE_ID = "assistant-message-stuck";
const OWNER_MEMBER_ID = "member-owner";
const REQUESTER_MEMBER_ID = "member-requester";
const MODEL_ID = "gpt-5.5";

const SANDBOX_NAME = "sandbox-stuck";

const HEARTBEAT_KEY = `generation:heartbeat:${CONVERSATION_ID}:${STREAM_ID}`;

const revokeFailure = new PrismaConnectionError({
  cause: new Prisma.PrismaClientKnownRequestError("Timed out fetching a connection", {
    code: "P2024",
    clientVersion: "7",
  }),
  operation: "updateMany",
  model: "MemberAgentConversationHarnessSession",
});

const partialMessage = (metadata: Record<string, unknown>) => ({
  id: ASSISTANT_MESSAGE_ID,
  role: "assistant",
  parts: [],
  metadata,
});

interface ForceReleaseFixtureOptions {
  readonly clearedCount?: number;
  readonly harnessSandbox?: string | null;
  readonly heartbeatAlive?: boolean;
  readonly lockHeld?: boolean;
  readonly persistedParts?: number;
  readonly reply?: Record<string, unknown> | null;
  readonly revokeFails?: boolean;
  readonly updatedAt?: Date;
}

const forceReleaseFixture = ({
  clearedCount = 1,
  harnessSandbox = SANDBOX_NAME,
  heartbeatAlive = false,
  lockHeld = false,
  persistedParts = 3,
  reply = partialMessage({ timing: { startedAt: 0, steps: [] }, traceId: STREAM_ID }),
  revokeFails = false,
  updatedAt = new Date(0),
}: ForceReleaseFixtureOptions = {}) => {
  const sandboxLookups: Array<Record<string, unknown>> = [];
  const clearedSandboxes: string[] = [];
  const selections: Array<Record<string, unknown>> = [];
  const latestEventReads: Array<Record<string, unknown>> = [];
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
  const revokedTokens: string[] = [];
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
            conversationType: "codex",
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
      memberAgentConversationCodingSandbox: {
        findFirst: (request: Record<string, unknown>) => {
          sandboxLookups.push(request);

          return Effect.succeed(
            harnessSandbox === null ? null : { vercelSandboxName: harnessSandbox },
          );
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
        findFirst: (request: Record<string, unknown>) =>
          Effect.sync(() => {
            latestEventReads.push(request);

            return reply === null
              ? null
              : {
                  assistantMessage: {
                    id: ASSISTANT_MESSAGE_ID,
                    message: reply,
                    persistedParts,
                    modelId: MODEL_ID,
                    modelProvider: ModelProvider.OpenAICodex,
                    reasoningEffort: null,
                    triggeredById: OWNER_MEMBER_ID,
                  },
                };
          }),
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
    Layer.succeed(VercelSandbox, {
      getSandboxWithoutResume: (name: string) =>
        Effect.succeed({
          clearCredentialRules: Effect.sync(() => {
            clearedSandboxes.push(name);
            calls.push("clearCredentialRules");
          }),
        }),
    } as unknown as VercelSandbox),
    Layer.succeed(HarnessSessions, {
      revokeRecallToken: (conversationId: string) =>
        revokeFails
          ? Effect.fail(revokeFailure)
          : Effect.sync(() => {
              revokedTokens.push(conversationId);
              calls.push("revokeRecallToken");
            }),
    } as unknown as HarnessSessions),
  );

  return {
    assistantMessageUpdates,
    calls,
    clearedSandboxes,
    continuationSchedules,
    conversationUpdates,
    conversationWrites,
    forceReleased,
    heartbeatReads,
    interrupted,
    latestEventReads,
    layer,
    passedLocks,
    queuedMessageUpdates,
    resumed,
    revokedTokens,
    sandboxLookups,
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
      expect(fixture.latestEventReads).toMatchObject([
        { where: { conversationId: CONVERSATION_ID, parentId: null } },
      ]);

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
        conversationType: "codex",
        memberId: REQUESTER_MEMBER_ID,
        modelId: MODEL_ID,
        modelProvider: ModelProvider.OpenAICodex,
        reasoningEffort: undefined,
      });
      expect(fixture.resumed[0]).not.toHaveProperty("assistantMessageId");
      expect(fixture.resumed[0]?.streamId).not.toBe(STREAM_ID);
      expect(fixture.passedLocks).toStrictEqual([fixture.resumed[0]?.unlockId]);

      expect(fixture.sandboxStops).toStrictEqual([]);
      expect(fixture.continuationSchedules).toStrictEqual([]);
      expect(fixture.calls).toStrictEqual([
        "clear",
        "interrupt",
        "clearCredentialRules",
        "revokeRecallToken",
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

  it.effect("resumes an empty placeholder in place so no orphan reply is left behind", () => {
    const fixture = forceReleaseFixture({ persistedParts: 0 });

    return Effect.gen(function* () {
      yield* ForceReleaseStuckGenerations.run({}, Option.none());

      expect(fixture.resumed).toHaveLength(1);
      expect(fixture.resumed[0]).toMatchObject({
        chatId: CONVERSATION_ID,
        conversationType: "codex",
        assistantMessageId: ASSISTANT_MESSAGE_ID,
      });
    }).pipe(Effect.provide(fixture.layer));
  });

  it.effect("clears a dead harness turn's credential rules while its lock is still held", () => {
    const fixture = forceReleaseFixture();

    return Effect.gen(function* () {
      yield* ForceReleaseStuckGenerations.run({}, Option.none());

      expect(fixture.sandboxLookups).toStrictEqual([
        {
          where: {
            conversationId: CONVERSATION_ID,
            state: { not: "Expired" },
            conversation: { conversationType: { not: "reintersect" } },
          },
          select: { vercelSandboxName: true },
        },
      ]);
      expect(fixture.clearedSandboxes).toStrictEqual([SANDBOX_NAME]);
      expect(fixture.calls.indexOf("clearCredentialRules")).toBeLessThan(
        fixture.calls.indexOf("forceRelease"),
      );
    }).pipe(Effect.provide(fixture.layer));
  });

  it.effect("revokes a dead harness turn's recall token before the lock can pass on", () => {
    const fixture = forceReleaseFixture();

    return Effect.gen(function* () {
      yield* ForceReleaseStuckGenerations.run({}, Option.none());

      expect(fixture.revokedTokens).toStrictEqual([CONVERSATION_ID]);
      expect(fixture.calls.indexOf("revokeRecallToken")).toBeGreaterThan(
        fixture.calls.indexOf("clearCredentialRules"),
      );
      expect(fixture.calls.indexOf("revokeRecallToken")).toBeLessThan(
        fixture.calls.indexOf("forceRelease"),
      );
    }).pipe(Effect.provide(fixture.layer));
  });

  it.effect("still releases and resumes the run when the recall token cannot be revoked", () => {
    const fixture = forceReleaseFixture({ revokeFails: true });

    return Effect.gen(function* () {
      yield* ForceReleaseStuckGenerations.run({}, Option.none());

      expect(fixture.revokedTokens).toStrictEqual([]);
      expect(fixture.forceReleased).toStrictEqual([CONVERSATION_ID]);
      expect(fixture.resumed).toHaveLength(1);
    }).pipe(Effect.provide(fixture.layer));
  });

  it.effect("leaves the sandbox alone without a live harness sandbox", () => {
    const fixture = forceReleaseFixture({ harnessSandbox: null });

    return Effect.gen(function* () {
      yield* ForceReleaseStuckGenerations.run({}, Option.none());

      expect(fixture.clearedSandboxes).toStrictEqual([]);
      expect(fixture.resumed).toHaveLength(1);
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
      expect(fixture.revokedTokens).toStrictEqual([]);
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

const EARLIER_STREAM_ID = "stream-earlier";

const RESUMED_STEP = {
  id: ASSISTANT_MESSAGE_ID,
  role: "assistant",
  parts: [
    { type: "step-start", startedAt: 0 },
    { type: "reasoning", state: "done", text: "**Picking it back up**" },
  ],
  metadata: { timing: { startedAt: 0, steps: [{ startedAt: 0, finishedAt: 5 }] } },
} as AgentUIMessage;

const ANSWERED_TURN = {
  id: ASSISTANT_MESSAGE_ID,
  role: "assistant",
  parts: [
    { type: "step-start", startedAt: 0 },
    {
      type: "tool-multiChoice",
      state: "output-available",
      toolCallId: "choice-1",
      input: { questions: [] },
      output: { answers: [] },
    },
  ],
  metadata: {
    timing: { startedAt: 0, finishedAt: 10, steps: [{ startedAt: 0, finishedAt: 10 }] },
    traceId: EARLIER_STREAM_ID,
  },
} as AgentUIMessage;

const CONTINUED_TURN = {
  ...ANSWERED_TURN,
  parts: [
    ...ANSWERED_TURN.parts,
    { type: "step-start", startedAt: 20 },
    { type: "reasoning", state: "done", text: "**Using the answer**" },
  ],
} as AgentUIMessage;

const seedStuckReply = Effect.gen(function* () {
  const db = yield* PrismaService;

  yield* db.memberAgentConversation.create({
    data: {
      id: CONVERSATION_ID,
      memberId: BRUNO_MEMBER_ID,
      organizationId: REINTERSECT_ORG_ID,
      ongoingStreamId: STREAM_ID,
      modelProvider: ModelProvider.OpenAICodex,
      modelId: MODEL_ID,
    },
  });
  yield* insertAssistantPlaceholder({
    chatId: CONVERSATION_ID,
    assistantMessageId: ASSISTANT_MESSAGE_ID,
    startedAt: 0,
    triggeredById: BRUNO_MEMBER_ID,
    modelProvider: ModelProvider.OpenAICodex,
    modelId: MODEL_ID,
  });
});

const resumedHere = (resumed: ReadonlyArray<ResumeGenerationOptions>) =>
  Array.filter(resumed, ({ chatId }) => chatId === CONVERSATION_ID);

describe("ForceReleaseStuckGenerations over stored replies", () => {
  it.effect("keeps the resume-once guard after the resumed stream writes its first step", () => {
    const fixture = forceReleaseFixture();

    return Effect.gen(function* () {
      const db = yield* PrismaService;

      yield* seedStuckReply;
      yield* ForceReleaseStuckGenerations.run({}, Option.none());

      const [resumed] = resumedHere(fixture.resumed);

      expect(resumed).toMatchObject({
        assistantMessageId: ASSISTANT_MESSAGE_ID,
        conversationType: "reintersect",
      });

      yield* db.memberAgentConversation.update({
        where: { id: CONVERSATION_ID },
        data: { ongoingStreamId: resumed.streamId },
      });

      const writer = yield* makeTranscriptWriter({
        conversationId: CONVERSATION_ID,
        streamId: resumed.streamId,
      });

      yield* writer.step(RESUMED_STEP);

      const stepped = yield* db.memberAgentConversationAssistantMessage.findUniqueOrThrow({
        where: { id: ASSISTANT_MESSAGE_ID },
      });

      expect(stepped.message).toMatchObject({
        metadata: {
          recovery: { resumedFromStreamId: STREAM_ID },
          traceId: resumed.streamId,
        },
      });

      yield* ForceReleaseStuckGenerations.run({}, Option.none());

      expect(resumedHere(fixture.resumed)).toHaveLength(1);
      expect(
        yield* db.memberAgentConversation.findUniqueOrThrow({ where: { id: CONVERSATION_ID } }),
      ).toMatchObject({ ongoingStreamId: null, hasError: true });
    }).pipe(Effect.provide(Layer.mergeAll(fixture.layer, createAllDbsLayer({ seed: true }))));
  });

  it.effect("auto-resumes a stuck continuation once its step shells carry its stream id", () => {
    const fixture = forceReleaseFixture();

    return Effect.gen(function* () {
      yield* seedStuckReply;

      const earlier = yield* makeTranscriptWriter({
        conversationId: CONVERSATION_ID,
        streamId: EARLIER_STREAM_ID,
      });

      yield* earlier.seal(ANSWERED_TURN);

      const continuation = yield* makeTranscriptWriter({
        conversationId: CONVERSATION_ID,
        streamId: STREAM_ID,
      });

      yield* continuation.reopen(ASSISTANT_MESSAGE_ID);
      yield* continuation.step(CONTINUED_TURN);
      yield* ForceReleaseStuckGenerations.run({}, Option.none());

      const resumed = resumedHere(fixture.resumed);

      expect(resumed).toHaveLength(1);
      expect(resumed[0]).not.toHaveProperty("assistantMessageId");
    }).pipe(Effect.provide(Layer.mergeAll(fixture.layer, createAllDbsLayer({ seed: true }))));
  });
});
