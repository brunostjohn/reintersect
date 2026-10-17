import type { TranscriptPart } from "@reintersect/database/agentTranscript";
import type { UIMessage } from "ai";
import { KeyValueStore } from "@effect/platform";
import { describe, expect, it } from "@effect/vitest";
import { PrismaService } from "@reintersect/database";
import { assembleAssistantMessageRow } from "@reintersect/database/agentTranscript/prisma";
import { Prisma } from "@reintersect/database/generatedClient";
import { RedisClientService, UserModelCredentialsProvider } from "@reintersect/effect/services";
import { AnalyticsTestLayer, PosthogTest } from "@reintersect/effect/test";
import { Array, Effect, Either, Layer, Option, pipe, TestClock } from "effect";
import { vi } from "vitest";
import { NotificationsTest, NotificationsTestLayer } from "#testFixtures/notifications";

const POST_ID = "post-1";

const AUTHOR_ID = "member-1";

const HOLDER_ID = "member-2";

const ORGANIZATION_ID = "organization-1";

const TEAM_ID = "team-1";

const USER_ID = "user-1";

const NOW = new Date("2026-09-23T15:00:00.000Z");

const QUESTION =
  "You wrote that Fabia takes over billing. Who is handing it over, you or someone else?";

const flags = vi.hoisted(() => ({ extras: true }));

vi.mock("#memory/extrasFlag", async () => {
  const { Effect: EffectRuntime } = await import("effect");

  return { memoryExtrasOn: () => EffectRuntime.succeed(flags.extras) };
});

vi.mock("#memory/route", async () => {
  const { Effect: EffectRuntime } = await import("effect");

  return {
    resolveSubscriptionRoute: () =>
      EffectRuntime.succeed({
        route: { kind: "openrouter" },
        fallbackReason: "credentials_missing",
      }),
  };
});

vi.mock("@reintersect/tiptap/server", async () => {
  const { Effect: EffectRuntime } = await import("effect");

  return {
    convertToMarkdown: (kind: string, value: unknown) =>
      EffectRuntime.succeed(typeof value === "string" ? value : `${kind}`),
  };
});

const { openMemoryClarification } = await import("#memory/initiations/clarification");

const POST = {
  id: POST_ID,
  authorId: AUTHOR_ID,
  content: "Morning all. Fabia takes over billing from today.",
  createdAt: new Date("2026-09-23T09:00:00.000Z"),
  teamId: TEAM_ID,
  title: "Billing handover",
  author: {
    member: {
      agentInitiationsEnabled: true,
      deactivated: false,
      organizationId: ORGANIZATION_ID,
      userId: USER_ID,
      user: { firstName: "Bruno", lastName: "St John" },
    },
  },
  team: { name: "Platform" },
};

const NEWEST_CONVERSATION = {
  modelId: "gpt-5.6-luna",
  modelProvider: "OpenAICodex",
  reasoningEffort: "high",
};

const MEMBERS = [
  { id: AUTHOR_ID, user: { firstName: "Bruno", lastName: "St John" } },
  { id: HOLDER_ID, user: { firstName: "Fabia", lastName: "Moreno" } },
];

const state = {
  answered: 0,
  claimed: 1,
  conversationFails: false,
  post: POST as Record<string, unknown> | null,
};

const store = {
  conversations: [] as Array<Record<string, unknown>>,
  events: [] as Array<Record<string, unknown>>,
  segments: [] as Array<Record<string, unknown>>,
  items: [] as Array<Record<string, unknown>>,
  details: [] as Array<Record<string, unknown>>,
  initiations: [] as Array<Record<string, unknown>>,
  removed: [] as Array<Record<string, unknown>>,
  updates: [] as Array<Record<string, unknown>>,
};

const reset = (overrides: Partial<typeof state> = {}) =>
  Effect.sync(() => {
    state.answered = 0;
    state.claimed = 1;
    state.conversationFails = false;
    state.post = { ...POST };
    Object.assign(state, overrides);
    store.conversations = [];
    store.events = [];
    store.segments = [];
    store.items = [];
    store.details = [];
    store.initiations = [];
    store.removed = [];
    store.updates = [];
    flags.extras = true;
  });

const recordRows =
  (table: "events" | "segments" | "items" | "details") =>
  ({ data }: { readonly data: ReadonlyArray<Record<string, unknown>> }) =>
    Effect.sync(() => {
      store[table].push(...data);

      return { count: data.length };
    });

const PrismaTestLayer = Layer.succeed(PrismaService, {
  $transaction: (effect: Effect.Effect<unknown>) => effect,
  member: { findMany: () => Effect.succeed(MEMBERS) },
  teamMessageBoardPost: { findUnique: () => Effect.succeed(state.post) },
  memberAgentInitiation: {
    createMany: ({ data }: { readonly data: ReadonlyArray<Record<string, unknown>> }) =>
      Effect.sync(() => {
        if (state.claimed === 1) store.initiations.push(...data);

        return { count: state.claimed };
      }),
    deleteMany: (request: Record<string, unknown>) =>
      Effect.sync(() => {
        store.removed.push(request);

        return { count: 1 };
      }),
    updateMany: (request: Record<string, unknown>) =>
      Effect.sync(() => {
        store.updates.push(request);

        return { count: 1 };
      }),
  },
  memberAgentConversation: {
    count: () => Effect.succeed(state.answered),
    findFirst: () => Effect.succeed(NEWEST_CONVERSATION),
    create: ({ data }: { readonly data: Record<string, unknown> }) =>
      state.conversationFails
        ? Effect.die(new Error("conversation create failed"))
        : Effect.sync(() => {
            store.conversations.push(data);

            return data;
          }),
    deleteMany: (request: Record<string, unknown>) =>
      Effect.sync(() => {
        store.removed.push(request);

        return { count: 1 };
      }),
  },
  memberAgentConversationEvent: { createMany: recordRows("events") },
  memberAgentConversationAssistantSegment: { createMany: recordRows("segments") },
  memberAgentConversationAssistantItem: { createMany: recordRows("items") },
  memberAgentConversationAssistantItemDetail: { createMany: recordRows("details") },
} as never);

const testLayer = Layer.mergeAll(
  AnalyticsTestLayer,
  NotificationsTestLayer,
  PrismaTestLayer,
  Layer.succeed(KeyValueStore.KeyValueStore, {} as never),
  Layer.succeed(RedisClientService, {} as never),
  Layer.succeed(UserModelCredentialsProvider, {} as never),
);

interface OpenedConversation {
  readonly assistantMessages: {
    readonly create: {
      readonly id: string;
      readonly message: UIMessage;
      readonly completedAt: Date;
      readonly schemaVersion: number;
    };
  };
  readonly systemEvents: {
    readonly create: { readonly kind: string; readonly data: { readonly summary: string } };
  };
}

const opened = () => store.conversations[0] as unknown as OpenedConversation;

const reassembledOpener = () => {
  const { create: assistant } = opened().assistantMessages;

  return Either.getOrThrow(
    assembleAssistantMessageRow({
      id: assistant.id,
      message: assistant.message,
      segments: Array.map(store.segments, ({ anchor, part }) => ({
        anchor: anchor as number,
        part: part === Prisma.DbNull ? null : (part as TranscriptPart),
      })),
      items: Array.map(store.items, ({ id, partIndex }) => ({
        id: id as string,
        partIndex: partIndex as number,
        detail: pipe(
          Array.findFirst(store.details, ({ itemId }) => itemId === id),
          Option.map(({ part }) => ({ part: part as TranscriptPart })),
          Option.getOrNull,
        ),
      })),
    }),
  );
};

const scheduledNotifications = Effect.gen(function* () {
  const notifications = yield* NotificationsTest;

  return yield* notifications.getScheduledNotifications;
});

const capturedEvent = (name: string) =>
  Effect.gen(function* () {
    const posthog = yield* PosthogTest;

    const events = yield* posthog.getCapturedEvents;

    return Array.findLast(events, ({ event }) => event === name).pipe(Option.getOrUndefined);
  });

const runClarification = (at: Date = NOW) =>
  Effect.gen(function* () {
    yield* TestClock.setTime(at.getTime());
    yield* openMemoryClarification({
      candidateMemberIds: [AUTHOR_ID],
      newHolderMemberId: HOLDER_ID,
      postId: POST_ID,
      question: QUESTION,
      role: "billing",
      roleSlug: "billing",
    });
  });

describe("openMemoryClarification", () => {
  it.effect("opens one circle shared conversation that pings the author", () =>
    Effect.gen(function* () {
      yield* reset();
      yield* runClarification();

      const [conversation] = store.conversations;
      const [initiation] = store.initiations;

      expect(initiation).toMatchObject({
        dayLocal: null,
        memberId: AUTHOR_ID,
        organizationId: ORGANIZATION_ID,
        status: "pending",
        subjectKey: `role_handover:${POST_ID}:billing`,
        trigger: "memory_clarification",
      });
      expect(conversation).toMatchObject({
        initiatedFromPostId: POST_ID,
        memberId: AUTHOR_ID,
        organizationId: ORGANIZATION_ID,
        purpose: "chat",
        title: "From your agent: who is handing this role over?",
        state: { create: { eventCount: 2, messageCount: 1 } },
      });
      expect(conversation?.sharedWithCircles).toStrictEqual({
        create: { teamId: TEAM_ID, permission: "readWrite" },
      });
      expect(Array.filter(store.events, ({ parentId }) => parentId === undefined)).toHaveLength(2);
      expect(store.updates[0]).toMatchObject({ data: { status: "opened" } });
    }).pipe(Effect.provide(testLayer)),
  );

  it.effect("leaves the opener unread and notifies the author with the question", () =>
    Effect.gen(function* () {
      yield* reset();
      yield* runClarification();

      const [conversation] = store.conversations;
      const [notification] = yield* scheduledNotifications;

      expect(conversation).toMatchObject({
        lastRespondedAt: NOW,
        lastRespondedById: AUTHOR_ID,
      });
      expect(conversation).not.toHaveProperty("readStates");
      expect(notification).toMatchObject({
        id: "agent-conversation-initiated",
        idempotencyKey: conversation?.id,
        payload: { conversationId: conversation?.id, body: QUESTION },
      });
      expect(notification?.options).not.toHaveProperty("delay");
    }).pipe(Effect.provide(testLayer)),
  );

  it.effect("writes the opener as one assistant message with the author's mention", () =>
    Effect.gen(function* () {
      yield* reset();
      yield* runClarification();

      const { parts } = reassembledOpener();
      const [part] = parts;
      const text = part?.type === "text" ? part.text : "";

      expect(parts).toHaveLength(1);
      expect(text).toContain(`<Mention type="person" id="${AUTHOR_ID}" />`);
      expect(text).toContain(`<Mention type="circle" id="${TEAM_ID}" />`);
      expect(text).toContain("> Fabia takes over billing from today.");
      expect(text).toContain(QUESTION);
    }).pipe(Effect.provide(testLayer)),
  );

  it.effect("stores the opener as sealed tier rows that reassemble to the message", () =>
    Effect.gen(function* () {
      yield* reset();
      yield* runClarification();

      const { create: assistant } = opened().assistantMessages;
      const openerEvent = Array.findFirst(
        store.events,
        ({ assistantMessageId }) => assistantMessageId === assistant.id,
      );
      const timing = { startedAt: NOW.getTime(), finishedAt: NOW.getTime(), steps: [] };

      expect(assistant).toMatchObject({
        message: { id: assistant.id, role: "assistant", metadata: { timing }, parts: [] },
        completedAt: NOW,
        schemaVersion: 2,
      });
      expect(reassembledOpener()).toStrictEqual({
        id: assistant.id,
        role: "assistant",
        metadata: { timing },
        parts: [{ type: "text", text: expect.stringContaining(QUESTION), state: "done" }],
      });
      expect(
        Array.filter(store.events, ({ parentId }) =>
          Option.exists(openerEvent, ({ id }) => id === parentId),
        ),
      ).toHaveLength(store.segments.length);
    }).pipe(Effect.provide(testLayer)),
  );

  it.effect("carries the post into the conversation as an initiation brief", () =>
    Effect.gen(function* () {
      yield* reset();
      yield* runClarification();

      const { create: system } = opened().systemEvents;
      const { summary } = system.data;

      expect(system.kind).toBe("agent_initiation");
      expect(summary).toContain(`<Mention type="conversation" id="${POST_ID}" />`);
      expect(summary).toContain("handing billing to Fabia Moreno");
      expect(summary).toContain("Do not ask it again.");
    }).pipe(Effect.provide(testLayer)),
  );

  it.effect("reports the initiation with the clarification trigger", () =>
    Effect.gen(function* () {
      yield* reset();
      yield* runClarification();

      const captured = yield* capturedEvent("agent_conversation_initiated");

      expect(captured?.properties).toMatchObject({
        trigger: "memory_clarification",
        memory_count: 0,
      });
    }).pipe(Effect.provide(testLayer)),
  );

  it.effect("asks nothing once the role was already claimed", () =>
    Effect.gen(function* () {
      yield* reset({ claimed: 0 });
      yield* runClarification();

      expect(store.conversations).toStrictEqual([]);
    }).pipe(Effect.provide(testLayer)),
  );

  it.effect("asks nothing once someone replied in a conversation from that post", () =>
    Effect.gen(function* () {
      yield* reset({ answered: 1 });
      yield* runClarification();

      expect(store.conversations).toStrictEqual([]);
      expect(store.initiations).toStrictEqual([]);
    }).pipe(Effect.provide(testLayer)),
  );

  it.effect("asks nothing about a post older than seven days", () =>
    Effect.gen(function* () {
      yield* reset();
      yield* runClarification(new Date("2026-10-02T15:00:00.000Z"));

      expect(store.conversations).toStrictEqual([]);
      expect(store.initiations).toStrictEqual([]);
    }).pipe(Effect.provide(testLayer)),
  );

  it.effect("asks nothing when the author turned agent initiations off", () =>
    Effect.gen(function* () {
      yield* reset({
        post: {
          ...POST,
          author: { member: { ...POST.author.member, agentInitiationsEnabled: false } },
        },
      });
      yield* runClarification();

      expect(store.conversations).toStrictEqual([]);
      expect(store.initiations).toStrictEqual([]);
    }).pipe(Effect.provide(testLayer)),
  );

  it.effect("asks nothing when the author is gone or deactivated", () =>
    Effect.gen(function* () {
      yield* reset({ post: null });
      yield* runClarification();

      expect(store.conversations).toStrictEqual([]);

      yield* reset({
        post: { ...POST, author: { member: { ...POST.author.member, deactivated: true } } },
      });
      yield* runClarification();

      expect(store.conversations).toStrictEqual([]);
    }).pipe(Effect.provide(testLayer)),
  );

  it.effect("releases the claim when opening fails, so the retry asks again", () =>
    Effect.gen(function* () {
      yield* reset({ conversationFails: true });
      yield* Effect.exit(runClarification());

      expect(store.conversations).toStrictEqual([]);
      expect(store.removed).toContainEqual({
        where: { id: expect.any(String), status: "pending" },
      });
    }).pipe(Effect.provide(testLayer)),
  );

  it.effect("asks nothing while the extras flag is off", () =>
    Effect.gen(function* () {
      yield* reset();
      flags.extras = false;
      yield* runClarification();

      expect(store.conversations).toStrictEqual([]);
      expect(store.initiations).toStrictEqual([]);
    }).pipe(Effect.provide(testLayer)),
  );
});
