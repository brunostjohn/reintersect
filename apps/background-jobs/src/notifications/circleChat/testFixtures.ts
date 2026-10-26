import type { ChatNotificationMode } from "@reintersect/effect/schema/circleChat";
import type { JSONContent } from "@tiptap/core";
import { createId } from "@paralleldrive/cuid2";
import { ALL_HANDS_TEAM_ID, PrismaService } from "@reintersect/database";
import { createUlid } from "@reintersect/database/ulid";
import {
  circleChatViewingRedisKey,
  memberFocusedRedisKey,
  viewingRedisKey,
} from "@reintersect/effect/schema";
import { PosthogTestLayer, RedisTestLayer, runRedisCommand } from "@reintersect/effect/test";
import { circleChatClientMutators, circleChatSystemMutators } from "@reintersect/zero/mutations";
import { BRUNO_CTX, createAllDbsLayer, runMutator } from "@reintersect/zero/test";
import { Clock, Effect, Layer } from "effect";
import { ensureAgentActor } from "#circleAgent/actor";
import { ChatNotificationsFlagCache } from "#notifications/circleChat/flag";
import { NotificationsTestLayer } from "#testFixtures/notifications";

type SessionCtx = typeof BRUNO_CTX;

export const CHAT_TEAM_ID = ALL_HANDS_TEAM_ID;

export const ChatNotificationsTestLayer = Layer.mergeAll(
  createAllDbsLayer({ seed: true }),
  PosthogTestLayer,
  RedisTestLayer,
  NotificationsTestLayer,
);

export const ChatNotificationsOff = Layer.succeed(
  ChatNotificationsFlagCache,
  new ChatNotificationsFlagCache({ isEnabled: () => Effect.succeed(false) }),
);

export const mentionDocument = (memberId: string, text: string): JSONContent => ({
  type: "doc",
  content: [
    {
      type: "paragraph",
      content: [
        { type: "mention", attrs: { id: memberId, itemType: "person", text: "Someone" } },
        { type: "text", text },
      ],
    },
  ],
});

interface SendChatOptions {
  readonly ctx: SessionCtx;
  readonly content: JSONContent;
  readonly postId?: string;
  readonly replyToMessageId?: string;
}

export const sendChat = Effect.fn("test.sendChat")(function* ({
  ctx,
  content,
  postId,
  replyToMessageId,
}: SendChatOptions) {
  const id = createId();
  const createdAt = Date.now();

  yield* runMutator(circleChatClientMutators.send, {
    args: {
      teamId: CHAT_TEAM_ID,
      id,
      eventId: createUlid(createdAt),
      createdAt,
      content,
      postId,
      postSubscriberId: postId === undefined ? undefined : createId(),
      replyToMessageId,
    },
    ctx,
  });

  return id;
});

export const fileIntoNewConversation = Effect.fn("test.fileIntoNewConversation")(function* (
  messageIds: ReadonlyArray<string>,
) {
  const postId = createId();

  yield* ensureAgentActor;
  yield* runMutator(circleChatSystemMutators.applyStructuring, {
    args: {
      teamId: CHAT_TEAM_ID,
      requestKey: createId(),
      newConversations: [{ key: "N1", postId, titleText: "Pricing page launch" }],
      placements: messageIds.map((messageId) => ({ messageId, conversation: "new:N1" })),
      cardUpdates: [],
      phaseChanges: [],
    },
    ctx: BRUNO_CTX,
  });

  return postId;
});

interface ChangePhaseOptions {
  readonly postId: string;
  readonly phase: "discussing" | "waiting" | "agreed" | "decided" | "done" | "quiet";
  readonly waitingOnMemberIds?: ReadonlyArray<string>;
  readonly whyMessageId?: string;
}

export const changePhase = Effect.fn("test.changePhase")(function* ({
  postId,
  phase,
  waitingOnMemberIds = [],
  whyMessageId,
}: ChangePhaseOptions) {
  const changeId = createId();

  yield* runMutator(circleChatSystemMutators.applyStructuring, {
    args: {
      teamId: CHAT_TEAM_ID,
      requestKey: createId(),
      newConversations: [],
      placements: [],
      cardUpdates: [],
      phaseChanges: [
        {
          postId,
          phase,
          changeId,
          evidenceAt: Date.now(),
          cause: "model",
          whyMessageId,
          evidenceMessageIds: whyMessageId === undefined ? [] : [whyMessageId],
          waitingOnMemberIds,
        },
      ],
    },
    ctx: BRUNO_CTX,
  });

  return changeId;
});

export const setChatMode = Effect.fn("test.setChatMode")(function* (
  memberId: string,
  chatNotificationMode: ChatNotificationMode,
) {
  const db = yield* PrismaService;

  yield* db.teamMember.updateMany({
    where: { teamId: CHAT_TEAM_ID, memberId },
    data: { chatNotificationMode },
  });
});

const viewerInstance = (memberId: string) => `${memberId}:connection-1`;

export const watchCircleChat = Effect.fn("test.watchCircleChat")(function* (memberId: string) {
  const now = yield* Clock.currentTimeMillis;

  yield* runRedisCommand((redis) =>
    redis.zadd(circleChatViewingRedisKey(CHAT_TEAM_ID), now, viewerInstance(memberId)),
  );
});

interface OpenConversationPaneOptions {
  readonly memberId: string;
  readonly postId: string;
  readonly focused: boolean;
}

export const openConversationPane = Effect.fn("test.openConversationPane")(function* ({
  memberId,
  postId,
  focused,
}: OpenConversationPaneOptions) {
  const now = yield* Clock.currentTimeMillis;

  yield* runRedisCommand((redis) =>
    redis.zadd(viewingRedisKey(postId), now, viewerInstance(memberId)),
  );
  yield* runRedisCommand((redis) =>
    redis.zadd(memberFocusedRedisKey(memberId), now, viewerInstance(memberId)),
  ).pipe(Effect.when(() => focused));
});
