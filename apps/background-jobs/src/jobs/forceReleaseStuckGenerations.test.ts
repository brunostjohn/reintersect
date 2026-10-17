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
import { AnalyticsService, RedisClientService, VercelSandbox } from "@reintersect/effect/services";
import { RedisTestLayer } from "@reintersect/effect/test/redis";
import { createAllDbsLayer } from "@reintersect/zero/test";
import { Array, Duration, Effect, Layer, Logger, Option, TestClock } from "effect";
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
const REQUESTER_USER_ID = "user-requester";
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

interface ObservedLease {
  readonly acquisitionId: string;
  readonly leaseUntil: number;
  readonly unlockId: string;
}

const DEAD_LEASE: ObservedLease = {
  acquisitionId: "acquisition-dead",
  leaseUntil: 30_000,
  unlockId: "unlock-dead",
};

interface CapturedAnalytics {
  readonly subject: unknown;
  readonly event: string;
  readonly properties: unknown;
}

interface ForceReleaseFixtureOptions {
  readonly breakOutcome?: "broken" | "held" | "unlocked";
  readonly clearedCount?: number;
  readonly harnessSandbox?: string | null;
  readonly heartbeatAlive?: boolean;
  readonly lockHeld?: boolean;
  readonly observedLease?: Option.Option<ObservedLease>;
  readonly onClear?: Effect.Effect<void, never, RedisClientService>;
  readonly persistedParts?: number;
  readonly queuedClaimCount?: number;
  readonly reply?: Record<string, unknown> | null;
  readonly revokeFails?: boolean;
  readonly transcriptWrittenAt?: Date;
  readonly updatedAt?: Date;
  readonly waitHoldTasks?: ReadonlyArray<{ readonly id: string }>;
}

const forceReleaseFixture = ({
  breakOutcome = "broken",
  clearedCount = 1,
  harnessSandbox = SANDBOX_NAME,
  heartbeatAlive = false,
  lockHeld = false,
  observedLease = Option.some(DEAD_LEASE),
  onClear = Effect.void,
  persistedParts = 3,
  queuedClaimCount = 0,
  reply = partialMessage({ timing: { startedAt: 0, steps: [] }, traceId: STREAM_ID }),
  revokeFails = false,
  transcriptWrittenAt = new Date(0),
  updatedAt = new Date(0),
  waitHoldTasks = [],
}: ForceReleaseFixtureOptions = {}) => {
  const analytics: CapturedAnalytics[] = [];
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
  const brokenLeases: ObservedLease[] = [];
  const passedLocks: string[] = [];
  const resumed: ResumeGenerationOptions[] = [];
  const sandboxStops: string[] = [];
  const continuationSchedules: string[] = [];
  const revokedTokens: string[] = [];
  const calls: string[] = [];

  const layer = Layer.mergeAll(
    Layer.succeed(PrismaService, {
      $transaction: (effect: Effect.Effect<unknown>) => effect,
      $queryRaw: () => Effect.succeed([{ created: 0 }]),
      member: {
        findUnique: () => Effect.succeed({ id: REQUESTER_MEMBER_ID, userId: REQUESTER_USER_ID }),
      },
      memberAgentConversation: {
        findUnique: () =>
          Effect.succeed({
            assistantMessages: [{ updatedAt: transcriptWrittenAt }],
            conversationType: "codex",
            deletedAt: null,
            member: { id: OWNER_MEMBER_ID, userId: "user-owner" },
            memberId: OWNER_MEMBER_ID,
            modelId: MODEL_ID,
            modelProvider: ModelProvider.OpenAICodex,
            organizationId: REINTERSECT_ORG_ID,
            purpose: "execute",
            reasoningEffort: null,
            state: {
              ongoingStreamId: STREAM_ID,
              generationRequestedAt: new Date(0),
              generationRequestedById: REQUESTER_MEMBER_ID,
            },
            tasks: waitHoldTasks,
          }),
      },
      memberAgentConversationState: {
        findMany: (request: Record<string, unknown>) => {
          selections.push(request);

          return Effect.succeed([
            { id: CONVERSATION_ID, ongoingStreamId: STREAM_ID, updatedAt },
            { id: "conversation-released", ongoingStreamId: null, updatedAt },
          ]);
        },
        updateMany: (request: { readonly data: Record<string, unknown> }) => {
          if ("generationRequestedById" in request.data) {
            conversationWrites.push(request);
            calls.push("stageRequest");

            return Effect.succeed({ count: 1 });
          }

          conversationUpdates.push(request);
          calls.push("clear");

          return onClear.pipe(Effect.as({ count: clearedCount }));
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
        count: () => Effect.succeed(queuedClaimCount),
        updateMany: (request: Record<string, unknown>) => {
          queuedMessageUpdates.push(request);
          calls.push("releaseQueuedClaims");

          return Effect.succeed({ count: 3 });
        },
      },
      memberAgentConversationTask: {
        count: () => Effect.succeed(0),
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
        breakIfHeldBy: (lease: ObservedLease) =>
          Effect.sync(() => {
            calls.push("breakIfHeld");

            if (breakOutcome === "broken") brokenLeases.push(lease);

            return breakOutcome;
          }),
        forceRelease: Effect.sync(() => {
          forceReleased.push(id);
          calls.push("forceRelease");
        }),
        isLocked: Effect.succeed(true),
        lease: Effect.sync(() => {
          calls.push("observeLock");

          return observedLease;
        }),
        passLock: (unlockId: string) =>
          Effect.sync(() => {
            passedLocks.push(unlockId);
            calls.push("passLock");
          }),
        unlock: Effect.sync(() => {
          calls.push("unlock");
        }),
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
    Layer.succeed(AnalyticsService, {
      forSubject: (subject: unknown) => ({
        capture: (event: string, properties: unknown) =>
          Effect.sync(() => {
            analytics.push({ subject, event, properties });
          }),
      }),
    } as unknown as AnalyticsService),
  );

  return {
    analytics,
    assistantMessageUpdates,
    brokenLeases,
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
          where: { ongoingStreamId: { not: null }, conversation: { deletedAt: null } },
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
          data: { ongoingStreamId: null },
        },
      ]);
      expect(fixture.interrupted).toStrictEqual([STREAM_ID]);
      expect(fixture.brokenLeases).toStrictEqual([DEAD_LEASE]);
      expect(fixture.forceReleased).toStrictEqual([]);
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
        "observeLock",
        "clear",
        "interrupt",
        "breakIfHeld",
        "lock",
        "clearCredentialRules",
        "revokeRecallToken",
        "releaseQueuedClaims",
        "releaseContinuationClaims",
        "deleteCompactions",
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
      expect(fixture.calls.indexOf("clearCredentialRules")).toBeGreaterThan(
        fixture.calls.indexOf("lock"),
      );
      expect(fixture.calls.indexOf("clearCredentialRules")).toBeLessThan(
        fixture.calls.indexOf("passLock"),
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
        fixture.calls.indexOf("passLock"),
      );
    }).pipe(Effect.provide(fixture.layer));
  });

  it.effect("still releases and resumes the run when the recall token cannot be revoked", () => {
    const fixture = forceReleaseFixture({ revokeFails: true });

    return Effect.gen(function* () {
      yield* ForceReleaseStuckGenerations.run({}, Option.none());

      expect(fixture.revokedTokens).toStrictEqual([]);
      expect(fixture.brokenLeases).toStrictEqual([DEAD_LEASE]);
      expect(fixture.resumed).toHaveLength(1);
    }).pipe(Effect.provide(fixture.layer));
  });

  it.effect("takes the open lock without breaking anything when no lease held it", () => {
    const fixture = forceReleaseFixture({ observedLease: Option.none() });

    return Effect.gen(function* () {
      yield* ForceReleaseStuckGenerations.run({}, Option.none());

      expect(fixture.calls).not.toContain("breakIfHeld");
      expect(fixture.calls.slice(0, 4)).toStrictEqual([
        "observeLock",
        "clear",
        "interrupt",
        "lock",
      ]);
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
          data: { ongoingStreamId: null },
        },
        {
          where: { id: CONVERSATION_ID, ongoingStreamId: null },
          data: { hasError: true, queuePausedAt: new Date(0) },
        },
      ]);
      expect(fixture.sandboxStops).toStrictEqual([CONVERSATION_ID]);
      expect(fixture.continuationSchedules).toStrictEqual([CONVERSATION_ID]);
      expect(fixture.calls.slice(-4)).toStrictEqual([
        "clear",
        "unlock",
        "scheduleSandboxStop",
        "scheduleContinuations",
      ]);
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
        data: { ongoingStreamId: null },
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
          data: { ongoingStreamId: null },
        },
      ]);
      expect(fixture.interrupted).toStrictEqual([]);
      expect(fixture.forceReleased).toStrictEqual([]);
      expect(fixture.brokenLeases).toStrictEqual([]);
      expect(fixture.revokedTokens).toStrictEqual([]);
      expect(fixture.queuedMessageUpdates).toStrictEqual([]);
      expect(fixture.taskUpdates).toStrictEqual([]);
      expect(fixture.systemEventDeletes).toStrictEqual([]);
      expect(fixture.resumed).toStrictEqual([]);
      expect(fixture.sandboxStops).toStrictEqual([]);
      expect(fixture.calls).toStrictEqual(["observeLock", "clear"]);
    }).pipe(Effect.provide(fixture.layer));
  });

  it.effect(
    "leaves a live run's lock, claims and staged request alone when another lease holds it",
    () => {
      const fixture = forceReleaseFixture({ breakOutcome: "held" });

      return Effect.gen(function* () {
        yield* ForceReleaseStuckGenerations.run({}, Option.none());

        expect(fixture.calls).toStrictEqual(["observeLock", "clear", "interrupt", "breakIfHeld"]);
        expect(fixture.conversationUpdates).toStrictEqual([
          {
            where: { id: CONVERSATION_ID, ongoingStreamId: STREAM_ID },
            data: { ongoingStreamId: null },
          },
        ]);
        expect(fixture.interrupted).toStrictEqual([STREAM_ID]);
        expect(fixture.brokenLeases).toStrictEqual([]);
        expect(fixture.forceReleased).toStrictEqual([]);
        expect(fixture.clearedSandboxes).toStrictEqual([]);
        expect(fixture.revokedTokens).toStrictEqual([]);
        expect(fixture.queuedMessageUpdates).toStrictEqual([]);
        expect(fixture.taskUpdates).toStrictEqual([]);
        expect(fixture.systemEventDeletes).toStrictEqual([]);
        expect(fixture.resumed).toStrictEqual([]);
        expect(fixture.sandboxStops).toStrictEqual([]);
        expect(fixture.continuationSchedules).toStrictEqual([]);
      }).pipe(Effect.provide(fixture.layer));
    },
  );

  it.effect("leaves the conversation to a fresh run that took the lock first", () => {
    const fixture = forceReleaseFixture({ breakOutcome: "unlocked", lockHeld: true });

    return Effect.gen(function* () {
      yield* ForceReleaseStuckGenerations.run({}, Option.none());

      expect(fixture.calls).toStrictEqual(["observeLock", "clear", "interrupt", "breakIfHeld"]);
      expect(fixture.resumed).toStrictEqual([]);
      expect(fixture.assistantMessageUpdates).toStrictEqual([]);
      expect(fixture.queuedMessageUpdates).toStrictEqual([]);
      expect(fixture.taskUpdates).toStrictEqual([]);
      expect(fixture.clearedSandboxes).toStrictEqual([]);
      expect(fixture.revokedTokens).toStrictEqual([]);
      expect(fixture.conversationUpdates).toHaveLength(1);
    }).pipe(Effect.provide(fixture.layer));
  });
});

const SILENT_MINUTES = 11;

const collectWarnings = (warnings: Array<unknown>) =>
  Logger.replace(
    Logger.defaultLogger,
    Logger.make(({ logLevel, message }) => {
      if (logLevel.label === "WARN") warnings.push(message);
    }),
  );

describe("ForceReleaseStuckGenerations signals", () => {
  it.effect("records one worker restart failure for the dead turn it releases", () => {
    const fixture = forceReleaseFixture();

    return Effect.gen(function* () {
      yield* ForceReleaseStuckGenerations.run({}, Option.none());

      expect(fixture.analytics).toStrictEqual([
        {
          subject: {
            memberId: REQUESTER_MEMBER_ID,
            orgId: REINTERSECT_ORG_ID,
            userId: REQUESTER_USER_ID,
          },
          event: "agent_turn_failed",
          properties: {
            conversation_id: CONVERSATION_ID,
            stream_id: STREAM_ID,
            model_id: MODEL_ID,
            model_provider: ModelProvider.OpenAICodex,
            agent_kind: "codex",
            duration_ms: 0,
            outcome: "worker_restart",
            conversation_purpose: "execute",
            turn_trigger: "user",
            $insert_id: `agent-turn-failed-${STREAM_ID}`,
          },
        },
      ]);
    }).pipe(Effect.provide(fixture.layer));
  });

  it.effect("names the queued message that started the dead turn", () => {
    const fixture = forceReleaseFixture({ queuedClaimCount: 1 });

    return Effect.gen(function* () {
      yield* ForceReleaseStuckGenerations.run({}, Option.none());

      expect(fixture.analytics).toMatchObject([
        { properties: { outcome: "worker_restart", turn_trigger: "queued_message" } },
      ]);
    }).pipe(Effect.provide(fixture.layer));
  });

  it.effect("records nothing when another release already cleared the turn", () => {
    const fixture = forceReleaseFixture({ clearedCount: 0 });

    return Effect.gen(function* () {
      yield* ForceReleaseStuckGenerations.run({}, Option.none());

      expect(fixture.analytics).toStrictEqual([]);
    }).pipe(Effect.provide(fixture.layer));
  });

  it.effect("warns when a live turn has written nothing past the threshold", () => {
    const fixture = forceReleaseFixture({ heartbeatAlive: true });
    const warnings: Array<unknown> = [];

    return Effect.gen(function* () {
      yield* TestClock.setTime(Duration.toMillis(Duration.minutes(SILENT_MINUTES)));
      yield* ForceReleaseStuckGenerations.run({}, Option.none());

      expect(warnings).toStrictEqual([
        [
          `A live agent turn has written nothing for ${SILENT_MINUTES} minutes`,
          {
            conversationId: CONVERSATION_ID,
            streamId: STREAM_ID,
            agentKind: "codex",
            minutes: SILENT_MINUTES,
          },
        ],
      ]);
      expect(fixture.conversationUpdates).toStrictEqual([]);
      expect(fixture.analytics).toStrictEqual([]);
    }).pipe(Effect.provide(Layer.mergeAll(fixture.layer, collectWarnings(warnings))));
  });

  it.effect("stays quiet while a live turn holds for a monitor or background agent", () => {
    const fixture = forceReleaseFixture({
      heartbeatAlive: true,
      waitHoldTasks: [{ id: "task-monitor" }],
    });
    const warnings: Array<unknown> = [];

    return Effect.gen(function* () {
      yield* TestClock.setTime(Duration.toMillis(Duration.minutes(SILENT_MINUTES)));
      yield* ForceReleaseStuckGenerations.run({}, Option.none());

      expect(warnings).toStrictEqual([]);
    }).pipe(Effect.provide(Layer.mergeAll(fixture.layer, collectWarnings(warnings))));
  });

  it.effect("stays quiet while a live turn wrote within the threshold", () => {
    const fixture = forceReleaseFixture({
      heartbeatAlive: true,
      transcriptWrittenAt: new Date(Duration.toMillis(Duration.minutes(SILENT_MINUTES - 2))),
    });
    const warnings: Array<unknown> = [];

    return Effect.gen(function* () {
      yield* TestClock.setTime(Duration.toMillis(Duration.minutes(SILENT_MINUTES)));
      yield* ForceReleaseStuckGenerations.run({}, Option.none());

      expect(warnings).toStrictEqual([]);
    }).pipe(Effect.provide(Layer.mergeAll(fixture.layer, collectWarnings(warnings))));
  });

  it.effect("never warns about a dead turn, which it releases instead", () => {
    const fixture = forceReleaseFixture();
    const warnings: Array<unknown> = [];

    return Effect.gen(function* () {
      yield* TestClock.setTime(Duration.toMillis(Duration.minutes(SILENT_MINUTES)));
      yield* ForceReleaseStuckGenerations.run({}, Option.none());

      expect(
        Array.filter(warnings, (warning) =>
          String(Array.ensure(warning)[0]).startsWith("A live agent turn"),
        ),
      ).toStrictEqual([]);
      expect(fixture.analytics).toHaveLength(1);
    }).pipe(Effect.provide(Layer.mergeAll(fixture.layer, collectWarnings(warnings))));
  });
});

const CONTINUATION_UNLOCK_ID = "unlock-continuation";

describe("ForceReleaseStuckGenerations against the real conversation lock", () => {
  it.effect(
    "never breaks a continuation that took the lock after the dead turn's lease ran out",
    () => {
      const fixture = forceReleaseFixture({
        onClear: Effect.flatMap(RedisClientService, (redis) =>
          redis
            .synchronizedMutex(CONVERSATION_ID, { unlockId: CONTINUATION_UNLOCK_ID })
            .unsafeLock.pipe(Effect.orDie),
        ),
      });

      return Effect.gen(function* () {
        const redis = yield* RedisClientService;

        yield* ForceReleaseStuckGenerations.run({}, Option.none());

        const continuation = redis.synchronizedMutex(CONVERSATION_ID, {
          unlockId: CONTINUATION_UNLOCK_ID,
        });

        expect(Option.map(yield* continuation.lease, ({ unlockId }) => unlockId)).toStrictEqual(
          Option.some(CONTINUATION_UNLOCK_ID),
        );
        yield* continuation.renew;
        expect(fixture.resumed).toStrictEqual([]);
        expect(fixture.assistantMessageUpdates).toStrictEqual([]);
        expect(fixture.queuedMessageUpdates).toStrictEqual([]);
        expect(fixture.taskUpdates).toStrictEqual([]);
        expect(fixture.systemEventDeletes).toStrictEqual([]);
        expect(fixture.clearedSandboxes).toStrictEqual([]);
        expect(fixture.revokedTokens).toStrictEqual([]);
        expect(fixture.conversationUpdates).toStrictEqual([
          {
            where: { id: CONVERSATION_ID, ongoingStreamId: STREAM_ID },
            data: { ongoingStreamId: null },
          },
        ]);
      }).pipe(Effect.provide(Layer.mergeAll(fixture.layer, RedisTestLayer)));
    },
  );

  it.effect("never breaks a continuation that replaced the dead turn's lease mid-sweep", () => {
    const fixture = forceReleaseFixture({
      onClear: Effect.flatMap(RedisClientService, (redis) =>
        Effect.all([
          redis.synchronizedMutex(CONVERSATION_ID, { unlockId: DEAD_LEASE.unlockId }).unlock,
          redis.synchronizedMutex(CONVERSATION_ID, { unlockId: CONTINUATION_UNLOCK_ID }).unsafeLock,
        ]).pipe(Effect.asVoid, Effect.orDie),
      ),
    });

    return Effect.gen(function* () {
      const redis = yield* RedisClientService;

      yield* redis.synchronizedMutex(CONVERSATION_ID, { unlockId: DEAD_LEASE.unlockId }).unsafeLock;
      yield* ForceReleaseStuckGenerations.run({}, Option.none());

      const continuation = redis.synchronizedMutex(CONVERSATION_ID, {
        unlockId: CONTINUATION_UNLOCK_ID,
      });

      yield* continuation.renew;
      expect(fixture.resumed).toStrictEqual([]);
      expect(fixture.queuedMessageUpdates).toStrictEqual([]);
      expect(fixture.taskUpdates).toStrictEqual([]);
    }).pipe(Effect.provide(Layer.mergeAll(fixture.layer, RedisTestLayer)));
  });

  it.effect("breaks the lease a dead turn still holds and passes the lock to its resume", () => {
    const fixture = forceReleaseFixture();

    return Effect.gen(function* () {
      const redis = yield* RedisClientService;
      const dead = redis.synchronizedMutex(CONVERSATION_ID, { unlockId: DEAD_LEASE.unlockId });

      yield* dead.unsafeLock;
      yield* ForceReleaseStuckGenerations.run({}, Option.none());

      const [resumed] = fixture.resumed;
      const resumedLock = redis.synchronizedMutex(CONVERSATION_ID, {
        unlockId: resumed?.unlockId ?? "",
      });

      expect(fixture.resumed).toHaveLength(1);
      expect((yield* dead.renew.pipe(Effect.flip))._tag).toBe("MutexLockNotOwnedError");
      yield* resumedLock.renew;
      yield* resumedLock.unlock;
    }).pipe(Effect.provide(Layer.mergeAll(fixture.layer, RedisTestLayer)));
  });
});

const EARLIER_STREAM_ID = "stream-earlier";
const FRESH_STREAM_ID = "stream-fresh";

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
      modelProvider: ModelProvider.OpenAICodex,
      modelId: MODEL_ID,
      state: { create: { ongoingStreamId: STREAM_ID } },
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

      yield* db.memberAgentConversationState.update({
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
        yield* db.memberAgentConversationState.findUniqueOrThrow({
          where: { id: CONVERSATION_ID },
        }),
      ).toMatchObject({ ongoingStreamId: null, hasError: true });
    }).pipe(Effect.provide(Layer.mergeAll(fixture.layer, createAllDbsLayer({ seed: true }))));
  });

  it.effect("keeps a fresh run's staged request so its claim still succeeds", () => {
    const fixture = forceReleaseFixture({ breakOutcome: "held" });

    return Effect.gen(function* () {
      const db = yield* PrismaService;

      yield* seedStuckReply;
      yield* db.memberAgentConversationState.update({
        where: { id: CONVERSATION_ID },
        data: { generationRequestedAt: new Date(0) },
      });
      yield* ForceReleaseStuckGenerations.run({}, Option.none());

      const claimed = yield* db.memberAgentConversationState.updateMany({
        where: {
          id: CONVERSATION_ID,
          OR: [{ ongoingStreamId: FRESH_STREAM_ID }, { generationRequestedAt: { not: null } }],
        },
        data: { ongoingStreamId: FRESH_STREAM_ID, generationRequestedAt: null },
      });

      expect(claimed.count).toBe(1);
      expect(resumedHere(fixture.resumed)).toStrictEqual([]);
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
