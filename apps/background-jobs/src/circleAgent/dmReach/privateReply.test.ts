import type { TranscriptPart } from "@reintersect/database/agentTranscript";
import { KeyValueStore } from "@effect/platform";
import { describe, expect, it } from "@effect/vitest";
import { PrismaService } from "@reintersect/database";
import { assembleAssistantMessageRow } from "@reintersect/database/agentTranscript/prisma";
import { Prisma } from "@reintersect/database/generatedClient";
import { RedisClientService, UserModelCredentialsProvider } from "@reintersect/effect/services";
import { AnalyticsTestLayer, PosthogTest } from "@reintersect/effect/test";
import { Array, Effect, Either, Exit, Layer, Option, pipe } from "effect";
import { vi } from "vitest";
import { NotificationsTest, NotificationsTestLayer } from "#testFixtures/notifications";

vi.mock("#memory/initiations/model", async () => {
  const { Effect: EffectRuntime, Option: OptionRuntime } = await import("effect");

  return {
    initiationModel: () =>
      EffectRuntime.succeed(
        OptionRuntime.some({
          modelId: "gpt-5.6-luna",
          modelProvider: "OpenAICodex",
          reasoningEffort: undefined,
        }),
      ),
  };
});

const { deliverPrivately, privateReplySubjectKey } = await import("./privateReply.ts");

const { PrivateReplyRecipientUnavailableError } = await import("./types.ts");

const TURN_ID = "turn-1";

const ASKER_ID = "member-asker";

const ORGANIZATION_ID = "organization-1";

const CIRCLE_ID = "circle-1";

const POST_ID = "post-1";

const ANSWER = "Fabia said the invoice goes out on Friday.";

const REPLY_DOCUMENT = {
  type: "doc",
  content: [{ type: "paragraph", content: [{ type: "text", text: ANSWER }] }],
};

const REPLY_MESSAGE = [
  ANSWER,
  "<Stats>",
  '<Stat label="Invoices due" value="12" />',
  "</Stats>",
].join("\n");

const EXISTING_CONVERSATION_ID = "conversation-existing";

const state = {
  asker: {
    userId: "user-asker",
    user: { firstName: "Maya", lastName: "Lind", name: null },
  } as Record<string, unknown> | null,
  delivered: Option.none<{ readonly conversationId: string | null }>(),
};

const store = {
  conversations: [] as Array<Record<string, unknown>>,
  events: [] as Array<Record<string, unknown>>,
  segments: [] as Array<Record<string, unknown>>,
  items: [] as Array<Record<string, unknown>>,
  details: [] as Array<Record<string, unknown>>,
  initiations: [] as Array<Record<string, unknown>>,
};

const reset = (overrides: Partial<typeof state> = {}) =>
  Effect.sync(() => {
    state.asker = {
      userId: "user-asker",
      user: { firstName: "Maya", lastName: "Lind", name: null },
    };
    state.delivered = Option.none();
    Object.assign(state, overrides);
    store.conversations = [];
    store.events = [];
    store.segments = [];
    store.items = [];
    store.details = [];
    store.initiations = [];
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
  member: { findFirst: () => Effect.succeed(state.asker) },
  memberAgentInitiation: {
    findUnique: () => Effect.succeed(Option.getOrNull(state.delivered)),
    create: ({ data }: { readonly data: Record<string, unknown> }) =>
      Effect.sync(() => {
        store.initiations.push(data);

        return data;
      }),
  },
  memberAgentConversation: {
    create: ({ data }: { readonly data: Record<string, unknown> }) =>
      Effect.sync(() => {
        store.conversations.push(data);

        return data;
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

const deliver = deliverPrivately({
  turnId: TURN_ID,
  organizationId: ORGANIZATION_ID,
  askerMemberId: ASKER_ID,
  circleId: CIRCLE_ID,
  postId: POST_ID,
  document: REPLY_DOCUMENT,
  message: REPLY_MESSAGE,
});

const capturedEvents = (name: string) =>
  Effect.gen(function* () {
    const posthog = yield* PosthogTest;

    const events = yield* posthog.getCapturedEvents;

    return Array.filter(events, ({ event }) => event === name);
  });

const scheduledNotifications = Effect.gen(function* () {
  const notifications = yield* NotificationsTest;

  return yield* notifications.getScheduledNotifications;
});

interface SeededConversation {
  readonly id: string;
  readonly assistantMessages: {
    readonly create: { readonly id: string; readonly message: { readonly parts: unknown } };
  };
}

const replyText = () => {
  const conversation = store.conversations[0] as unknown as SeededConversation;
  const { create: assistant } = conversation.assistantMessages;
  const message = Either.getOrThrow(
    assembleAssistantMessageRow({
      id: assistant.id,
      message: assistant.message as never,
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

  return Array.filterMap(message.parts, (part) =>
    part.type === "text" ? Option.some(part.text) : Option.none(),
  ).join("\n");
};

describe("deliverPrivately", () => {
  it.effect(
    "sends the answer to the asker as a private chat that isn't shared with the circle",
    () =>
      Effect.gen(function* () {
        yield* reset();
        yield* deliver;

        const [conversation] = store.conversations;
        const [initiation] = store.initiations;

        expect(store.conversations).toHaveLength(1);
        expect(conversation).toMatchObject({
          memberId: ASKER_ID,
          organizationId: ORGANIZATION_ID,
          purpose: "chat",
          title: "From your agent: what you asked about in a circle",
          initiatedFromPostId: POST_ID,
          modelProvider: "OpenAICodex",
          modelId: "gpt-5.6-luna",
          participants: { create: { memberId: ASKER_ID } },
        });
        expect(conversation).not.toHaveProperty("sharedWithCircles");
        expect(initiation).toMatchObject({
          organizationId: ORGANIZATION_ID,
          memberId: ASKER_ID,
          dayLocal: null,
          subjectKey: privateReplySubjectKey(TURN_ID),
          trigger: "circle_private_reply",
          status: "opened",
          conversationId: conversation?.id,
        });
        expect(replyText()).toContain(ANSWER);
        expect(replyText()).toContain('<Stat label="Invoices due" value="12" />');
        expect(replyText()).not.toContain("<AppBlock");
      }).pipe(Effect.provide(testLayer)),
  );

  it.effect("returns one pointer line for the circle that mentions the asker", () =>
    Effect.gen(function* () {
      yield* reset();

      const pointer = yield* deliver;

      expect(pointer).toEqual({
        type: "doc",
        content: [
          {
            type: "paragraph",
            content: [
              { type: "text", text: "I sent you what I found, " },
              {
                type: "mention",
                attrs: {
                  itemType: "person",
                  id: ASKER_ID,
                  text: "Maya Lind",
                  emoji: null,
                  contextLabel: null,
                },
              },
              { type: "text", text: "." },
            ],
          },
        ],
      });
    }).pipe(Effect.provide(testLayer)),
  );

  it.effect("notifies the asker and records the private delivery once", () =>
    Effect.gen(function* () {
      yield* reset();
      yield* deliver;

      const conversationId = store.conversations[0]?.id;
      const notifications = yield* scheduledNotifications;
      const events = yield* capturedEvents("circle_agent_reply_delivered_privately");

      expect(notifications).toHaveLength(1);
      expect(notifications[0]).toMatchObject({
        id: "agent-conversation-initiated",
        idempotencyKey: conversationId,
        payload: { conversationId, body: ANSWER, reason: "privateReply" },
      });
      expect(Array.map(events, ({ properties }) => properties)).toEqual([
        expect.objectContaining({
          reason: "dm_participants",
          $insert_id: `circle-agent-private-reply-${TURN_ID}`,
        }),
      ]);
    }).pipe(Effect.provide(testLayer)),
  );

  it.effect(
    "opens nothing new on a retry but still notifies about the conversation it opened",
    () =>
      Effect.gen(function* () {
        yield* reset({ delivered: Option.some({ conversationId: EXISTING_CONVERSATION_ID }) });

        const pointer = yield* deliver;
        const notifications = yield* scheduledNotifications;
        const events = yield* capturedEvents("circle_agent_reply_delivered_privately");

        expect(store.conversations).toEqual([]);
        expect(store.initiations).toEqual([]);
        expect(notifications).toHaveLength(1);
        expect(notifications[0]).toMatchObject({
          id: "agent-conversation-initiated",
          idempotencyKey: EXISTING_CONVERSATION_ID,
          payload: { conversationId: EXISTING_CONVERSATION_ID, reason: "privateReply" },
        });
        expect(Array.map(events, ({ properties }) => properties)).toEqual([
          expect.objectContaining({ $insert_id: `circle-agent-private-reply-${TURN_ID}` }),
        ]);
        expect(pointer.content?.[0]?.content?.[0]).toEqual({
          type: "text",
          text: "I sent you what I found, ",
        });
      }).pipe(Effect.provide(testLayer)),
  );

  it.effect("notifies no one on a retry whose conversation was deleted", () =>
    Effect.gen(function* () {
      yield* reset({ delivered: Option.some({ conversationId: null }) });
      yield* deliver;

      expect(store.conversations).toEqual([]);
      expect(yield* scheduledNotifications).toEqual([]);
    }).pipe(Effect.provide(testLayer)),
  );

  it.effect("still delivers when analytics fails", () =>
    Effect.gen(function* () {
      const posthog = yield* PosthogTest;

      yield* reset();
      yield* posthog.failCaptures;

      const exit = yield* Effect.exit(deliver);

      yield* posthog.resetFailures;

      expect(Exit.isSuccess(exit)).toBe(true);
      expect(store.conversations).toHaveLength(1);
    }).pipe(Effect.provide(testLayer)),
  );

  it.effect("refuses to deliver to an asker who is no longer active", () =>
    Effect.gen(function* () {
      yield* reset({ asker: null });

      const exit = yield* Effect.exit(deliver);

      expect(exit).toStrictEqual(
        Exit.fail(
          new PrivateReplyRecipientUnavailableError({
            memberId: ASKER_ID,
            message: "The member who asked is no longer active in this workspace.",
          }),
        ),
      );
      expect(store.conversations).toEqual([]);
      expect(yield* scheduledNotifications).toEqual([]);
    }).pipe(Effect.provide(testLayer)),
  );
});
