import type { RedisClientService, S3Service, WebPush } from "@reintersect/effect/services";
import { describe, expect, it } from "@effect/vitest";
import { PrismaService } from "@reintersect/database";
import { agentConversationViewingRedisKey, NotificationKeys } from "@reintersect/effect/schema";
import { RedisClientService as RedisClient } from "@reintersect/effect/services";
import { RedisTestLayer, S3TestLayer, WebPushTestLayer } from "@reintersect/effect/test";
import { appUrl } from "@reintersect/effect/utils";
import { Clock, Effect, Layer } from "effect";
import { vi } from "vitest";
import { AgentNeedsAttentionNotification } from "#notifications/agentNeedsAttention";

const CONVERSATION_ID = "conversation-1";
const OWNER_ID = "owner-1";

interface RunnableAgentNeedsAttentionNotification {
  run: (
    payload: { conversationId: string },
    context: { actorId?: string },
  ) => Effect.Effect<void, unknown, PrismaService | RedisClientService | S3Service | WebPush>;
}

const notification =
  AgentNeedsAttentionNotification as unknown as RunnableAgentNeedsAttentionNotification;

const multiChoicePart = (state: "input-available" | "output-available") => ({
  type: "tool-multiChoice",
  toolCallId: "call-1",
  state,
  input: { questions: [{ title: "Ship   it?", replies: ["yes", "no"] }] },
});

const assistantMessage = (state: "input-available" | "output-available") => ({
  id: "assistant-1",
  role: "assistant",
  parts: [multiChoicePart(state)],
});

interface CreatedNotificationRow {
  readonly memberId: string;
  readonly subject: string;
  readonly body: string;
  readonly deleteKeys: readonly string[];
  readonly readKeys: readonly string[];
  readonly redirectUrl?: string;
}

const makeCreateManyAndReturn = () =>
  vi.fn((_args: { data: readonly CreatedNotificationRow[] }) => Effect.succeed([]));

interface PrismaLayerOptions {
  readonly conversation?: { memberId: string; title: string | null } | null;
  readonly message?: unknown;
  readonly createManyAndReturn?: ReturnType<typeof makeCreateManyAndReturn>;
}

const makePrismaLayer = ({
  conversation = { memberId: OWNER_ID, title: "Ship the thing" },
  message = assistantMessage("input-available"),
  createManyAndReturn = makeCreateManyAndReturn(),
}: PrismaLayerOptions = {}) =>
  Layer.succeed(PrismaService, {
    memberAgentConversation: {
      findFirst: () => Effect.succeed(conversation),
    },
    memberAgentConversationEvent: {
      findFirst: () => Effect.succeed(message === null ? null : { assistantMessage: { message } }),
    },
    member: { findMany: () => Effect.succeed([]) },
    notification: { createManyAndReturn },
  } as never);

const NotificationTestLayer = (prismaLayer: Layer.Layer<PrismaService>) =>
  Layer.mergeAll(prismaLayer, RedisTestLayer, S3TestLayer, WebPushTestLayer);

const addViewingPresence = Effect.fn("test.addViewingPresence")(function* (memberId: string) {
  const redis = yield* RedisClient;
  const now = yield* Clock.currentTimeMillis;

  yield* Effect.promise(
    async () =>
      await redis.getConnection.zadd(
        agentConversationViewingRedisKey(CONVERSATION_ID),
        now,
        `${memberId}:connection-1`,
      ),
  );
});

describe("AgentNeedsAttentionNotification", () => {
  it.effect("notifies the owner when the agent is waiting and nobody is watching", () => {
    const createManyAndReturn = makeCreateManyAndReturn();

    return Effect.gen(function* () {
      yield* notification.run({ conversationId: CONVERSATION_ID }, {});

      expect(createManyAndReturn).toHaveBeenCalledTimes(1);
      const [row] = createManyAndReturn.mock.calls[0]?.[0]?.data ?? [];
      expect(row?.memberId).toBe(OWNER_ID);
      expect(row?.subject).toBe("Your agent has a question for you.");
      expect(row?.body).toBe("Ship it?");
      expect(row?.deleteKeys).toStrictEqual([NotificationKeys.agentConversation(CONVERSATION_ID)]);
      expect(row?.readKeys).toStrictEqual([NotificationKeys.agentConversation(CONVERSATION_ID)]);
      expect(row?.redirectUrl).toBe(`${appUrl}/agents/${CONVERSATION_ID}`);
    }).pipe(Effect.provide(NotificationTestLayer(makePrismaLayer({ createManyAndReturn }))));
  });

  it.effect("stays quiet while the owner is looking at the conversation", () => {
    const createManyAndReturn = makeCreateManyAndReturn();

    return Effect.gen(function* () {
      yield* addViewingPresence(OWNER_ID);
      yield* notification.run({ conversationId: CONVERSATION_ID }, {});

      expect(createManyAndReturn).not.toHaveBeenCalled();
    }).pipe(Effect.provide(NotificationTestLayer(makePrismaLayer({ createManyAndReturn }))));
  });

  it.effect("still notifies when only somebody else is looking", () => {
    const createManyAndReturn = makeCreateManyAndReturn();

    return Effect.gen(function* () {
      yield* addViewingPresence("someone-else");
      yield* notification.run({ conversationId: CONVERSATION_ID }, {});

      expect(createManyAndReturn).toHaveBeenCalledTimes(1);
    }).pipe(Effect.provide(NotificationTestLayer(makePrismaLayer({ createManyAndReturn }))));
  });

  it.effect("stays quiet once the question has been answered", () => {
    const createManyAndReturn = makeCreateManyAndReturn();

    return Effect.gen(function* () {
      yield* notification.run({ conversationId: CONVERSATION_ID }, {});

      expect(createManyAndReturn).not.toHaveBeenCalled();
    }).pipe(
      Effect.provide(
        NotificationTestLayer(
          makePrismaLayer({
            createManyAndReturn,
            message: assistantMessage("output-available"),
          }),
        ),
      ),
    );
  });

  it.effect("skips creation when the question is answered between selection and creation", () => {
    const createManyAndReturn = makeCreateManyAndReturn();
    const remaining = [assistantMessage("input-available"), assistantMessage("output-available")];

    const prismaLayer = Layer.succeed(PrismaService, {
      memberAgentConversation: {
        findFirst: () => Effect.succeed({ memberId: OWNER_ID, title: "Ship the thing" }),
      },
      memberAgentConversationEvent: {
        findFirst: () => Effect.succeed({ assistantMessage: { message: remaining.shift() } }),
      },
      member: { findMany: () => Effect.succeed([]) },
      notification: { createManyAndReturn },
    } as never);

    return Effect.gen(function* () {
      yield* notification.run({ conversationId: CONVERSATION_ID }, {});

      expect(createManyAndReturn).not.toHaveBeenCalled();
    }).pipe(Effect.provide(NotificationTestLayer(prismaLayer)));
  });

  it.effect("stays quiet while a newer generation is running", () => {
    const createManyAndReturn = makeCreateManyAndReturn();

    return Effect.gen(function* () {
      yield* notification.run({ conversationId: CONVERSATION_ID }, {});

      expect(createManyAndReturn).not.toHaveBeenCalled();
    }).pipe(
      Effect.provide(
        NotificationTestLayer(makePrismaLayer({ createManyAndReturn, conversation: null })),
      ),
    );
  });
});
