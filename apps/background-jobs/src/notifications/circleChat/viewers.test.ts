import type { RedisClientService, S3Service, WebPush } from "@reintersect/effect/services";
import { describe, expect, it } from "@effect/vitest";
import {
  AUSTIN_MEMBER_ID,
  BRUNO_MEMBER_ID,
  BRUNO_USER_ID,
  FABIA_MEMBER_ID,
  PrismaService,
} from "@reintersect/database";
import { createUlid } from "@reintersect/database/ulid";
import {
  circleChatViewingRedisKey,
  REALTIME_ACTIVITY_VIEWING_TTL,
} from "@reintersect/effect/schema";
import { RedisClientService as RedisClient } from "@reintersect/effect/services/redis";
import {
  AnalyticsTestLayer,
  observeRedisPublications,
  runRedisCommand,
  S3TestLayer,
  WebPushTest,
  WebPushTestLayer,
} from "@reintersect/effect/test";
import { textDocument } from "@reintersect/tiptap/isomorphic";
import { BRUNO_CTX, createAllDbsLayer, FABIA_CTX } from "@reintersect/zero/test";
import { Clock, Duration, Effect, Layer, Option } from "effect";
import { vi } from "vitest";
import { notificationKey } from "#lib/notifications/util";
import { ChatInlineReplyNotification } from "#notifications/circleChat/inlineReply";
import { ConversationLoopChangesNotification } from "#notifications/circleChat/loopChanges";
import {
  CHAT_TEAM_ID,
  ChatNotificationsTestLayer,
  changePhase,
  fileIntoNewConversation,
  mentionDocument,
  openConversationPane,
  sendChat,
  watchCircleChat,
} from "#notifications/circleChat/testFixtures";
import { withoutChatMessageViewers, withoutChatViewers } from "#notifications/circleChat/viewers";
import { ConversationWaitingOnYouNotification } from "#notifications/circleChat/waitingOnYou";
import { PersonMentionedInCommentNotification } from "#notifications/personMentionedInComment";
import { PostActivityNotification } from "#notifications/postActivity";
import { NotificationKeys } from "#notifications/utils";

vi.mock("#lib/notifications/index", async (importOriginal) => {
  const actual = await importOriginal<typeof import("#lib/notifications/index")>();

  return { ...actual, createNotificationEpisode: (options: unknown) => options };
});

interface EpisodeAlertFilter<Payload> {
  readonly filterAlertRecipients: (
    memberIds: string[],
    payload: Payload,
  ) => Effect.Effect<string[], unknown, PrismaService | RedisClientService>;
}

interface RunnableNotification<Payload> {
  readonly run: (
    payload: Payload,
    context: { actorId?: string },
  ) => Effect.Effect<unknown, unknown, PrismaService | RedisClientService | S3Service | WebPush>;
}

interface BurstPayload {
  readonly eventId: string;
  readonly excludedMemberIds: ReadonlyArray<string>;
  readonly postId: string;
  readonly repliesToId: string | null;
  readonly replyId: string;
  readonly teamId: string;
}

interface LoopDigestPayload {
  readonly teamId: string;
  readonly afterActivityId: string | null;
  readonly throughActivityId: string;
}

const burst = PostActivityNotification as unknown as EpisodeAlertFilter<BurstPayload>;

const loopDigest =
  ConversationLoopChangesNotification as unknown as EpisodeAlertFilter<LoopDigestPayload>;

const mention = PersonMentionedInCommentNotification as unknown as RunnableNotification<{
  readonly commentId: string;
  readonly mentionedMemberId: string;
}>;

const inlineReply = ChatInlineReplyNotification as unknown as RunnableNotification<{
  readonly messageId: string;
  readonly recipientMemberId: string;
}>;

const waitingOnYou = ConversationWaitingOnYouNotification as unknown as RunnableNotification<{
  readonly teamId: string;
  readonly postId: string;
  readonly memberId: string;
  readonly changeId: string;
  readonly whyMessageId: string | null;
}>;

const ViewingTestLayer = Layer.mergeAll(
  ChatNotificationsTestLayer,
  AnalyticsTestLayer,
  S3TestLayer,
  WebPushTestLayer,
);

const subscribeBruno = Effect.flatMap(PrismaService, (db) =>
  db.userWebPushSubscription.create({
    data: {
      userId: BRUNO_USER_ID,
      endpoint: "https://push.example.test/bruno",
      keysAuth: "auth",
      keysP256dh: "p256dh",
    },
  }),
);

const waitingBodies = (postId: string) =>
  Effect.flatMap(PrismaService, (db) =>
    db.notification.findMany({
      where: {
        memberId: BRUNO_MEMBER_ID,
        notificationType: "conversation-waiting-on-you",
        deleteKeys: { has: NotificationKeys.post(postId) },
      },
      select: { body: true },
    }),
  );

const brunosRows = (notificationType: string) =>
  Effect.flatMap(PrismaService, (db) =>
    db.notification.findMany({
      where: { memberId: BRUNO_MEMBER_ID, notificationType },
      select: { isRead: true },
    }),
  );

const alertsToBruno = <A, E, R>(operation: Effect.Effect<A, E, R>) =>
  Effect.gen(function* () {
    const webPush = yield* WebPushTest;

    const { publications } = yield* observeRedisPublications({ operation });

    return {
      published: publications.filter(({ channel }) => channel === notificationKey(BRUNO_MEMBER_ID))
        .length,
      pushed: (yield* webPush.getSentNotifications).length,
    };
  });

const fabiaMentionsBruno = sendChat({
  ctx: FABIA_CTX,
  content: mentionDocument(BRUNO_MEMBER_ID, " can you send the wordmark files?"),
});

const fabiaRepliesToBruno = Effect.gen(function* () {
  const question = yield* sendChat({
    ctx: BRUNO_CTX,
    content: textDocument("shall we ship the pricing page on friday?"),
  });
  const reply = yield* sendChat({
    ctx: FABIA_CTX,
    content: textDocument("friday works"),
    replyToMessageId: question,
  });

  return { question, reply };
});

describe("who counts as looking at a chat circle", () => {
  it.effect(
    "drops someone watching the circle's chat and keeps everyone else",
    () =>
      Effect.gen(function* () {
        const messageId = yield* sendChat({ ctx: FABIA_CTX, content: textDocument("morning") });

        yield* watchCircleChat(BRUNO_MEMBER_ID);

        expect(
          yield* withoutChatMessageViewers({
            memberIds: [BRUNO_MEMBER_ID, AUSTIN_MEMBER_ID],
            messageId,
          }),
        ).toStrictEqual([AUSTIN_MEMBER_ID]);
      }).pipe(Effect.provide(ChatNotificationsTestLayer)),
    { timeout: 60_000 },
  );

  it.effect(
    "counts an open conversation pane only while its tab is focused",
    () =>
      Effect.gen(function* () {
        const messageId = yield* sendChat({ ctx: FABIA_CTX, content: textDocument("morning") });
        const postId = yield* fileIntoNewConversation([messageId]);

        yield* openConversationPane({ memberId: BRUNO_MEMBER_ID, postId, focused: true });
        yield* openConversationPane({ memberId: AUSTIN_MEMBER_ID, postId, focused: false });

        expect(
          yield* withoutChatMessageViewers({
            memberIds: [BRUNO_MEMBER_ID, AUSTIN_MEMBER_ID],
            messageId,
          }),
        ).toStrictEqual([AUSTIN_MEMBER_ID]);
      }).pipe(Effect.provide(ChatNotificationsTestLayer)),
    { timeout: 60_000 },
  );

  it.effect(
    "doesn't count a pane on another view as watching the chat",
    () =>
      Effect.gen(function* () {
        const messageId = yield* sendChat({ ctx: FABIA_CTX, content: textDocument("morning") });
        const postId = yield* fileIntoNewConversation([messageId]);

        yield* openConversationPane({ memberId: BRUNO_MEMBER_ID, postId, focused: true });

        expect(
          yield* withoutChatViewers({
            memberIds: [BRUNO_MEMBER_ID],
            scope: { streamTeamId: Option.some(CHAT_TEAM_ID), panePostId: Option.none() },
          }),
        ).toStrictEqual([BRUNO_MEMBER_ID]);
      }).pipe(Effect.provide(ChatNotificationsTestLayer)),
    { timeout: 60_000 },
  );

  it.effect(
    "ignores presence that went stale",
    () =>
      Effect.gen(function* () {
        const messageId = yield* sendChat({ ctx: FABIA_CTX, content: textDocument("morning") });
        const now = yield* Clock.currentTimeMillis;

        yield* runRedisCommand((redis) =>
          redis.zadd(
            circleChatViewingRedisKey(CHAT_TEAM_ID),
            now - Duration.toMillis(REALTIME_ACTIVITY_VIEWING_TTL) - 1,
            `${BRUNO_MEMBER_ID}:connection-1`,
          ),
        );

        expect(
          yield* withoutChatMessageViewers({ memberIds: [BRUNO_MEMBER_ID], messageId }),
        ).toStrictEqual([BRUNO_MEMBER_ID]);
      }).pipe(Effect.provide(ChatNotificationsTestLayer)),
    { timeout: 60_000 },
  );

  it.effect(
    "alerts as usual when the presence read fails",
    () => {
      const failingRedis = Layer.succeed(RedisClient, {
        getConnection: {
          zremrangebyscore: () => Promise.reject(new Error("presence read failed")),
          zrange: () => Promise.resolve([]),
        },
      } as never);

      return Effect.gen(function* () {
        const messageId = yield* sendChat({ ctx: FABIA_CTX, content: textDocument("morning") });

        expect(
          yield* withoutChatMessageViewers({ memberIds: [BRUNO_MEMBER_ID], messageId }),
        ).toStrictEqual([BRUNO_MEMBER_ID]);
      }).pipe(Effect.provide(Layer.merge(createAllDbsLayer({ seed: true }), failingRedis)));
    },
    { timeout: 60_000 },
  );
});

describe("chat notifications for someone already looking", () => {
  it.effect(
    "a mention in the chat they're watching keeps its row but sends no toast or push",
    () =>
      Effect.gen(function* () {
        yield* subscribeBruno;
        const commentId = yield* fabiaMentionsBruno;

        yield* watchCircleChat(BRUNO_MEMBER_ID);

        expect(
          yield* alertsToBruno(
            mention.run(
              { commentId, mentionedMemberId: BRUNO_MEMBER_ID },
              { actorId: FABIA_MEMBER_ID },
            ),
          ),
        ).toStrictEqual({ published: 0, pushed: 0 });
        expect(yield* brunosRows("person-mentioned-in-comment")).toStrictEqual([{ isRead: false }]);
      }).pipe(Effect.provide(ViewingTestLayer)),
    { timeout: 60_000 },
  );

  it.effect(
    "a mention still reaches someone who isn't looking",
    () =>
      Effect.gen(function* () {
        yield* subscribeBruno;
        const commentId = yield* fabiaMentionsBruno;

        expect(
          yield* alertsToBruno(
            mention.run(
              { commentId, mentionedMemberId: BRUNO_MEMBER_ID },
              { actorId: FABIA_MEMBER_ID },
            ),
          ),
        ).toStrictEqual({ published: 1, pushed: 1 });
      }).pipe(Effect.provide(ViewingTestLayer)),
    { timeout: 60_000 },
  );

  it.effect(
    "an inline reply in the conversation pane they have open is quiet and already read",
    () =>
      Effect.gen(function* () {
        yield* subscribeBruno;
        const { question, reply } = yield* fabiaRepliesToBruno;
        const postId = yield* fileIntoNewConversation([question, reply]);

        yield* openConversationPane({ memberId: BRUNO_MEMBER_ID, postId, focused: true });

        expect(
          yield* alertsToBruno(
            inlineReply.run(
              { messageId: reply, recipientMemberId: BRUNO_MEMBER_ID },
              { actorId: FABIA_MEMBER_ID },
            ),
          ),
        ).toStrictEqual({ published: 0, pushed: 0 });
        expect(yield* brunosRows("chat-inline-reply")).toStrictEqual([{ isRead: true }]);
      }).pipe(Effect.provide(ViewingTestLayer)),
    { timeout: 60_000 },
  );

  it.effect(
    "an inline reply still reaches someone who isn't looking",
    () =>
      Effect.gen(function* () {
        yield* subscribeBruno;
        const { reply } = yield* fabiaRepliesToBruno;

        expect(
          yield* alertsToBruno(
            inlineReply.run(
              { messageId: reply, recipientMemberId: BRUNO_MEMBER_ID },
              { actorId: FABIA_MEMBER_ID },
            ),
          ),
        ).toStrictEqual({ published: 1, pushed: 1 });
        expect(yield* brunosRows("chat-inline-reply")).toStrictEqual([{ isRead: false }]);
      }).pipe(Effect.provide(ViewingTestLayer)),
    { timeout: 60_000 },
  );

  it.effect(
    "Waiting on you stays in their list but doesn't alert while they watch the chat it came from",
    () =>
      Effect.gen(function* () {
        yield* subscribeBruno;
        const ask = yield* sendChat({
          ctx: FABIA_CTX,
          content: textDocument("can you sign off the budget?"),
        });
        const postId = yield* fileIntoNewConversation([ask]);
        const changeId = yield* changePhase({
          postId,
          phase: "waiting",
          waitingOnMemberIds: [BRUNO_MEMBER_ID],
          whyMessageId: ask,
        });
        const payload = {
          teamId: CHAT_TEAM_ID,
          postId,
          memberId: BRUNO_MEMBER_ID,
          changeId,
          whyMessageId: ask,
        };

        yield* watchCircleChat(BRUNO_MEMBER_ID);

        expect(yield* alertsToBruno(waitingOnYou.run(payload, {}))).toStrictEqual({
          published: 0,
          pushed: 0,
        });
        expect(yield* brunosRows("conversation-waiting-on-you")).toStrictEqual([{ isRead: false }]);
      }).pipe(Effect.provide(ViewingTestLayer)),
    { timeout: 60_000 },
  );

  it.effect(
    "Waiting on you falls back to the conversation's line only when people may see it",
    () =>
      Effect.gen(function* () {
        const db = yield* PrismaService;

        const waitOn = Effect.fn("test.waitOn")(function* (lineShown: boolean) {
          const ask = yield* sendChat({
            ctx: FABIA_CTX,
            content: textDocument(
              `can you sign off the budget ${lineShown ? "today" : "this week"}?`,
            ),
          });
          const postId = yield* fileIntoNewConversation([ask]);
          const changeId = yield* changePhase({
            postId,
            phase: "waiting",
            waitingOnMemberIds: [BRUNO_MEMBER_ID],
            whyMessageId: ask,
          });

          yield* db.conversationCard.update({
            where: { id: postId },
            data: { waitingWhy: null, whereStands: "Finance needs the budget signed", lineShown },
          });
          yield* waitingOnYou.run(
            {
              teamId: CHAT_TEAM_ID,
              postId,
              memberId: BRUNO_MEMBER_ID,
              changeId,
              whyMessageId: null,
            },
            {},
          );

          return yield* waitingBodies(postId);
        });

        expect(yield* waitOn(false)).toStrictEqual([{ body: "" }]);
        expect(yield* waitOn(true)).toStrictEqual([{ body: "Finance needs the budget signed" }]);
      }).pipe(Effect.provide(ViewingTestLayer)),
    { timeout: 60_000 },
  );

  it.effect(
    "a conversation burst skips someone looking at its message and alerts the rest",
    () =>
      Effect.gen(function* () {
        const db = yield* PrismaService;

        const messageId = yield* sendChat({ ctx: FABIA_CTX, content: textDocument("pricing?") });
        const postId = yield* fileIntoNewConversation([messageId]);
        const entry = yield* db.circleStreamEntry.findUniqueOrThrow({ where: { messageId } });
        const payload = {
          eventId: entry.id,
          excludedMemberIds: [],
          postId,
          repliesToId: null,
          replyId: messageId,
          teamId: CHAT_TEAM_ID,
        };

        expect(
          [
            ...(yield* burst.filterAlertRecipients([BRUNO_MEMBER_ID, AUSTIN_MEMBER_ID], payload)),
          ].sort(),
        ).toStrictEqual([AUSTIN_MEMBER_ID, BRUNO_MEMBER_ID].sort());

        yield* watchCircleChat(BRUNO_MEMBER_ID);
        yield* openConversationPane({ memberId: AUSTIN_MEMBER_ID, postId, focused: true });

        expect(
          yield* burst.filterAlertRecipients([BRUNO_MEMBER_ID, AUSTIN_MEMBER_ID], payload),
        ).toStrictEqual([]);
      }).pipe(Effect.provide(ChatNotificationsTestLayer)),
    { timeout: 60_000 },
  );

  it.effect(
    "the loop digest skips someone watching the chat, but not someone with only a pane open",
    () =>
      Effect.gen(function* () {
        const messageId = yield* sendChat({ ctx: FABIA_CTX, content: textDocument("done!") });
        const postId = yield* fileIntoNewConversation([messageId]);
        const payload = {
          teamId: CHAT_TEAM_ID,
          afterActivityId: null,
          throughActivityId: createUlid(Date.now()),
        };

        yield* watchCircleChat(BRUNO_MEMBER_ID);
        yield* openConversationPane({ memberId: AUSTIN_MEMBER_ID, postId, focused: true });

        expect(
          yield* loopDigest.filterAlertRecipients([BRUNO_MEMBER_ID, AUSTIN_MEMBER_ID], payload),
        ).toStrictEqual([AUSTIN_MEMBER_ID]);
      }).pipe(Effect.provide(ChatNotificationsTestLayer)),
    { timeout: 60_000 },
  );
});
