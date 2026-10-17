import { KeyValueStore } from "@effect/platform";
import { describe, expect, it } from "@effect/vitest";
import { PrismaService } from "@reintersect/database";
import { RedisClientService, UserModelCredentialsProvider } from "@reintersect/effect/services";
import { AnalyticsTestLayer, PosthogTest } from "@reintersect/effect/test";
import { Array, Effect, Layer, Option, TestClock } from "effect";
import { vi } from "vitest";
import { InitiationSchedulerLive } from "#memory/initiations/scheduler";
import { BackgroundJobsTest, BackgroundJobsTestLayer } from "#testFixtures/backgroundJobs";
import { NotificationsTest, NotificationsTestLayer } from "#testFixtures/notifications";

const INITIATION_ID = "initiation-1";

const MEMBER_ID = "member-1";

const ORGANIZATION_ID = "organization-1";

const USER_ID = "user-1";

const NOW = new Date("2026-09-17T15:00:00.000Z");

const flags = vi.hoisted(() => ({ extras: true }));

const route = vi.hoisted(() => ({ subscription: false }));

vi.mock("#memory/extrasFlag", async () => {
  const { Effect: EffectRuntime } = await import("effect");

  return { memoryExtrasOn: () => EffectRuntime.succeed(flags.extras) };
});

vi.mock("#memory/route", async () => {
  const { Effect: EffectRuntime } = await import("effect");

  return {
    resolveSubscriptionRoute: () =>
      EffectRuntime.succeed({
        route: route.subscription
          ? {
              kind: "subscription",
              model: { id: "claude-sonnet-5" },
              modelProvider: "AnthropicClaudeCode",
              reasoningEffort: "medium",
            }
          : { kind: "openrouter" },
        fallbackReason: route.subscription ? undefined : "credentials_missing",
      }),
  };
});

const { openInitiatedConversation } = await import("#memory/initiations/open");

const SATURDAY = new Date("2026-09-19T15:00:00.000Z");

const PENDING_INITIATION = {
  id: INITIATION_ID,
  dayLocal: "2026-09-17",
  memberId: MEMBER_ID,
  memoryIds: ["memory-1"],
  organizationId: ORGANIZATION_ID,
  status: "pending",
  trigger: "commitment_due",
  member: {
    agentInitiationsEnabled: true,
    deactivated: false,
    timeZone: "America/Los_Angeles",
    userId: USER_ID,
    user: { firstName: "Bruno" },
  },
};

const MEMORY_ROW = {
  createdAt: new Date("2026-09-11T09:00:00.000Z"),
  id: "memory-1",
  text: "Bruno ships the billing migration by Thursday.",
  validUntil: null,
};

const NEWEST_CONVERSATION = {
  modelId: "gpt-5.6-luna",
  modelProvider: "OpenAICodex",
  reasoningEffort: "high",
};

const state = {
  initiation: PENDING_INITIATION as Record<string, unknown> | null,
  memories: [MEMORY_ROW] as ReadonlyArray<Record<string, unknown>>,
  newestConversation: NEWEST_CONVERSATION as Record<string, unknown> | null,
  participant: null as Record<string, unknown> | null,
};

const store = {
  conversations: [] as Array<Record<string, unknown>>,
  events: [] as Array<Record<string, unknown>>,
  participantQueries: [] as Array<Record<string, unknown>>,
  removed: [] as Array<Record<string, unknown>>,
  updates: [] as Array<Record<string, unknown>>,
};

const reset = (overrides: Partial<typeof state> = {}) =>
  Effect.sync(() => {
    state.initiation = { ...PENDING_INITIATION };
    state.memories = [MEMORY_ROW];
    state.newestConversation = NEWEST_CONVERSATION;
    state.participant = null;
    Object.assign(state, overrides);
    store.conversations = [];
    store.events = [];
    store.participantQueries = [];
    store.removed = [];
    store.updates = [];
    flags.extras = true;
    route.subscription = false;
  });

const PrismaTestLayer = Layer.succeed(PrismaService, {
  $transaction: (effect: Effect.Effect<unknown>) => effect,
  agentMemory: { findMany: () => Effect.succeed(state.memories) },
  member: { findMany: () => Effect.succeed([]) },
  memberAgentInitiation: {
    findUnique: () => Effect.succeed(state.initiation),
    updateMany: (request: Record<string, unknown>) =>
      Effect.sync(() => {
        store.updates.push(request);

        return { count: 1 };
      }),
  },
  memberAgentConversation: {
    findFirst: () => Effect.succeed(state.newestConversation),
    create: ({ data }: { readonly data: Record<string, unknown> }) =>
      Effect.sync(() => {
        store.conversations.push(data);

        return { conversationType: "reintersect", ...data };
      }),
    deleteMany: (request: Record<string, unknown>) =>
      Effect.sync(() => {
        store.removed.push(request);

        return { count: 1 };
      }),
  },
  memberAgentConversationEvent: {
    create: ({ data }: { readonly data: Record<string, unknown> }) =>
      Effect.sync(() => {
        store.events.push(data);

        return data;
      }),
  },
  memberAgentConversationParticipant: {
    findFirst: (request: Record<string, unknown>) =>
      Effect.sync(() => {
        store.participantQueries.push(request);

        return state.participant;
      }),
  },
} as never);

const RedisTestLayer = Layer.succeed(RedisClientService, {
  synchronizedMutex: () => ({
    unsafeLock: Effect.void,
    passLock: () => Effect.void,
    unlock: Effect.void,
  }),
} as never);

const testLayer = Layer.mergeAll(
  AnalyticsTestLayer,
  NotificationsTestLayer,
  PrismaTestLayer,
  RedisTestLayer,
  Layer.succeed(KeyValueStore.KeyValueStore, {} as never),
  Layer.succeed(UserModelCredentialsProvider, {} as never),
  InitiationSchedulerLive.pipe(Layer.provideMerge(BackgroundJobsTestLayer)),
);

const capturedEvent = (name: string) =>
  Effect.gen(function* () {
    const posthog = yield* PosthogTest;

    const events = yield* posthog.getCapturedEvents;

    return Array.findLast(events, ({ event }) => event === name).pipe(Option.getOrUndefined);
  });

const scheduledNotifications = Effect.gen(function* () {
  const notifications = yield* NotificationsTest;

  return yield* notifications.getScheduledNotifications;
});

const runOpen = (at: Date = NOW) =>
  Effect.gen(function* () {
    yield* TestClock.setTime(at.getTime());
    yield* openInitiatedConversation(INITIATION_ID);

    const scheduled = yield* BackgroundJobsTest;

    return yield* scheduled.getScheduledJobs;
  });

describe("openInitiatedConversation", () => {
  it.effect("opens the conversation and schedules the first turn", () =>
    Effect.gen(function* () {
      yield* reset();

      const jobs = yield* runOpen();
      const [conversation] = store.conversations;
      const [event] = store.events;
      const [job] = jobs;

      expect(conversation).toMatchObject({
        memberId: MEMBER_ID,
        organizationId: ORGANIZATION_ID,
        purpose: "chat",
        title: "From your agent: a commitment is due today",
        modelProvider: "OpenAICodex",
        modelId: "gpt-5.6-luna",
        state: {
          create: {
            generationRequestedAt: expect.any(Date),
            generationRequestedById: MEMBER_ID,
            eventCount: 1,
            messageCount: 0,
          },
        },
      });
      expect(conversation?.systemEvents).toMatchObject({
        create: {
          kind: "agent_initiation",
          data: {
            summary: expect.stringContaining(
              'A commitment they recorded is due today: "Bruno ships the billing migration by Thursday." (recorded 2026-09-11)',
            ),
          },
        },
      });
      expect(event).toMatchObject({ conversationId: conversation?.id });
      expect(event?.sortPath).toBe(event?.id);
      expect(job).toMatchObject({
        jobId: "run-generation",
        idempotencyKey: `agent-initiation-${INITIATION_ID}`,
        payload: {
          chatId: conversation?.id,
          conversationType: "reintersect",
          initiationId: INITIATION_ID,
          memberId: MEMBER_ID,
          modelId: "gpt-5.6-luna",
          modelProvider: "OpenAICodex",
          reasoningEffort: "high",
        },
      });
      expect(Array.last(store.updates).pipe(Option.getOrUndefined)).toMatchObject({
        where: { id: INITIATION_ID, status: "pending" },
        data: { status: "opened", conversationId: conversation?.id },
      });
      expect(yield* capturedEvent("agent_conversation_initiated")).toMatchObject({
        properties: {
          conversation_id: conversation?.id,
          initiation_id: INITIATION_ID,
          trigger: "commitment_due",
          memory_count: 1,
          model_provider: "OpenAICodex",
          model_id: "gpt-5.6-luna",
        },
      });
    }).pipe(Effect.provide(testLayer)),
  );

  it.effect("leaves the opener unread and notifies the member who owns it", () =>
    Effect.gen(function* () {
      yield* reset();

      yield* runOpen();

      const [conversation] = store.conversations;
      const [notification] = yield* scheduledNotifications;

      expect(conversation).not.toHaveProperty("readStates");
      expect(conversation?.participants).toStrictEqual({
        create: { memberId: MEMBER_ID, lastParticipatedAt: NOW },
      });
      expect(notification).toMatchObject({
        id: "agent-conversation-initiated",
        idempotencyKey: conversation?.id,
        payload: {
          conversationId: conversation?.id,
          body: "a commitment you recorded is due today",
        },
        options: { delay: 120_000 },
      });
    }).pipe(Effect.provide(testLayer)),
  );

  it.effect("does not read a conversation shared with the member as their own", () =>
    Effect.gen(function* () {
      yield* reset();

      yield* runOpen();

      expect(store.participantQueries[0]).toMatchObject({
        where: { memberId: MEMBER_ID, sharedAt: null },
      });
    }).pipe(Effect.provide(testLayer)),
  );

  it.effect("falls back to the member's subscription route for the model", () =>
    Effect.gen(function* () {
      yield* reset({ newestConversation: null });
      route.subscription = true;

      const jobs = yield* runOpen();

      expect(jobs[0]).toMatchObject({
        payload: { modelProvider: "AnthropicClaudeCode", modelId: "claude-sonnet-5" },
      });
    }).pipe(Effect.provide(testLayer)),
  );

  it.effect("does nothing for a row that is no longer pending", () =>
    Effect.gen(function* () {
      yield* reset({ initiation: { ...PENDING_INITIATION, status: "opened" } });

      const jobs = yield* runOpen();

      expect(jobs).toStrictEqual([]);
      expect(store.conversations).toStrictEqual([]);
      expect(store.updates).toStrictEqual([]);
    }).pipe(Effect.provide(testLayer)),
  );

  it.effect("skips a row whose memories are gone", () =>
    Effect.gen(function* () {
      yield* reset({ memories: [] });

      const jobs = yield* runOpen();

      expect(jobs).toStrictEqual([]);
      expect(store.conversations).toStrictEqual([]);
      expect(store.updates[0]).toMatchObject({
        data: { status: "skipped", skipReason: "memories_gone" },
      });
    }).pipe(Effect.provide(testLayer)),
  );

  it.effect("skips a deactivated member", () =>
    Effect.gen(function* () {
      yield* reset({
        initiation: {
          ...PENDING_INITIATION,
          member: { ...PENDING_INITIATION.member, deactivated: true },
        },
      });

      const jobs = yield* runOpen();

      expect(jobs).toStrictEqual([]);
      expect(store.updates[0]).toMatchObject({
        data: { status: "skipped", skipReason: "inactive" },
      });
      expect(yield* capturedEvent("agent_initiation_skipped")).toMatchObject({
        properties: { reason: "inactive", trigger: "commitment_due" },
      });
    }).pipe(Effect.provide(testLayer)),
  );

  it.effect("skips a member who turned initiations off after the row was filed", () =>
    Effect.gen(function* () {
      yield* reset({
        initiation: {
          ...PENDING_INITIATION,
          member: { ...PENDING_INITIATION.member, agentInitiationsEnabled: false },
        },
      });

      const jobs = yield* runOpen();

      expect(jobs).toStrictEqual([]);
      expect(store.conversations).toStrictEqual([]);
      expect(store.updates[0]).toMatchObject({
        data: { status: "skipped", skipReason: "disabled_by_member" },
      });
      expect(yield* capturedEvent("agent_initiation_skipped")).toMatchObject({
        properties: { reason: "disabled_by_member", trigger: "commitment_due" },
      });
    }).pipe(Effect.provide(testLayer)),
  );

  it.effect("skips a local weekend", () =>
    Effect.gen(function* () {
      yield* reset();

      const jobs = yield* runOpen(SATURDAY);

      expect(jobs).toStrictEqual([]);
      expect(store.updates[0]).toMatchObject({
        data: { status: "skipped", skipReason: "weekend" },
      });
    }).pipe(Effect.provide(testLayer)),
  );

  it.effect("skips a member who already talked to the agent today", () =>
    Effect.gen(function* () {
      yield* reset({ participant: { id: "participant-1" } });

      const jobs = yield* runOpen();

      expect(jobs).toStrictEqual([]);
      expect(store.updates[0]).toMatchObject({
        data: { status: "skipped", skipReason: "had_conversation" },
      });
    }).pipe(Effect.provide(testLayer)),
  );

  it.effect("skips a member with no model to bill the turn to", () =>
    Effect.gen(function* () {
      yield* reset({ newestConversation: null });

      const jobs = yield* runOpen();

      expect(jobs).toStrictEqual([]);
      expect(store.updates[0]).toMatchObject({
        data: { status: "skipped", skipReason: "no_model" },
      });
      expect(yield* capturedEvent("agent_initiation_skipped")).toMatchObject({
        properties: { reason: "no_model" },
      });
    }).pipe(Effect.provide(testLayer)),
  );

  it.effect("skips when memory or the extras are off", () =>
    Effect.gen(function* () {
      yield* reset();
      flags.extras = false;

      const jobs = yield* runOpen();

      expect(jobs).toStrictEqual([]);
      expect(store.updates[0]).toMatchObject({
        data: { status: "skipped", skipReason: "flag_off" },
      });
    }).pipe(Effect.provide(testLayer)),
  );
});
