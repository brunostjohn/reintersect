import type { RedisClientService, S3Service, WebPush } from "@reintersect/effect/services";
import { describe, expect, it } from "@effect/vitest";
import { createId } from "@paralleldrive/cuid2";
import {
  ALL_HANDS_TEAM_ID,
  AUSTIN_MEMBER_ID,
  AUSTIN_USER_ID,
  BRUNO_MEMBER_ID,
  FABIA_MEMBER_ID,
  PrismaService,
} from "@reintersect/database";
import {
  activitySubjectKey,
  circleChatViewingRedisKey,
  getReplyPermalink,
  NotificationKeys,
} from "@reintersect/effect/schema";
import {
  AnalyticsTestLayer,
  RedisTestLayer,
  runRedisCommand,
  S3TestLayer,
  WebPushTest,
  WebPushTestLayer,
} from "@reintersect/effect/test";
import { appUrl } from "@reintersect/effect/utils";
import { CircleChatFlag, dmClientMutators, movedCommentId } from "@reintersect/zero/mutations";
import { BRUNO_CTX, createAllDbsLayer, FABIA_CTX, runMutator } from "@reintersect/zero/test";
import { Array, Clock, Effect, Layer } from "effect";
import { applyActivityActs } from "#activity/applyActs";
import { commentMentionSignals } from "#activity/signals/messageKinds";
import { createNotifications } from "#lib/notifications/util";
import {
  CONVERSATION_MOVED_FROM_DM_NOTIFICATION,
  ConversationMovedFromDmNotification,
} from "#notifications/conversationMovedFromDm";
import { resolveCommentMentionRecipients } from "#notifications/personMentionedInComment";

const AT = Date.UTC(2026, 9, 11, 9);

const TITLE = "Standup plan";

const MENTION_NOTIFICATION = "person-mentioned-in-comment";

interface MovedPayload {
  readonly moveRequestId: string;
  readonly mentionedMemberIds: ReadonlyArray<string>;
}

interface RunnableNotification {
  run: (
    payload: MovedPayload,
    context: { actorId?: string },
  ) => Effect.Effect<unknown, unknown, PrismaService | RedisClientService | S3Service | WebPush>;
}

const notification = ConversationMovedFromDmNotification as unknown as RunnableNotification;

const FlagOn = Layer.succeed(
  CircleChatFlag,
  CircleChatFlag.of({ isEnabled: () => Effect.succeed(true) }),
);

const MovedTestLayer = Layer.mergeAll(
  createAllDbsLayer({ seed: true }),
  AnalyticsTestLayer,
  RedisTestLayer,
  S3TestLayer,
  WebPushTestLayer,
);

const text = (value: string) => ({
  type: "doc",
  content: [{ type: "paragraph", content: [{ type: "text", text: value }] }],
});

const moveIntoAllHands = Effect.fn("test.moveIntoAllHands")(function* (messageCount: number) {
  const db = yield* PrismaService;

  const messages = yield* Effect.forEach(Array.range(1, messageCount), (index) =>
    db.memberChatMessage.create({
      data: {
        fromMemberId: index % 2 === 1 ? BRUNO_MEMBER_ID : FABIA_MEMBER_ID,
        toMemberId: index % 2 === 1 ? FABIA_MEMBER_ID : BRUNO_MEMBER_ID,
        content: text(`Standup line ${index}`),
        createdAt: new Date(AT + index * 1000),
      },
      select: { id: true },
    }),
  );
  const moveRequestId = createId();
  const postId = createId();

  yield* runMutator(dmClientMutators.requestMove, {
    args: {
      id: moveRequestId,
      partnerMemberId: FABIA_MEMBER_ID,
      teamId: ALL_HANDS_TEAM_ID,
      messageIds: Array.map(messages, ({ id }) => id),
      title: TITLE,
      systemMessageId: createId(),
      conversationId: createId(),
      reverseConversationId: createId(),
      createdAt: AT + 60_000,
    },
    ctx: BRUNO_CTX,
  });
  yield* runMutator(dmClientMutators.resolveMove, {
    args: {
      id: moveRequestId,
      approve: true,
      postId,
      linkMessageId: createId(),
      conversationId: createId(),
      reverseConversationId: createId(),
      decidedAt: AT + 120_000,
    },
    ctx: FABIA_CTX,
  });

  return { moveRequestId, postId, subjectKey: activitySubjectKey("conversation", postId) };
});

const austinInAllHands = {
  teamId_memberId: { teamId: ALL_HANDS_TEAM_ID, memberId: AUSTIN_MEMBER_ID },
};

const subscribeAustin = Effect.flatMap(PrismaService, (db) =>
  db.userWebPushSubscription.create({
    data: {
      userId: AUSTIN_USER_ID,
      endpoint: "https://push.example.test/austin",
      keysAuth: "auth",
      keysP256dh: "p256dh",
    },
  }),
);

const runMoved = (payload: MovedPayload) =>
  notification.run(payload, { actorId: BRUNO_MEMBER_ID }).pipe(Effect.provide(FlagOn));

const movedRows = Effect.flatMap(PrismaService, (db) =>
  db.notification.findMany({
    where: { notificationType: CONVERSATION_MOVED_FROM_DM_NOTIFICATION },
    orderBy: { memberId: "asc" },
  }),
);

const itemsOn = (subjectKey: string) =>
  Effect.flatMap(PrismaService, (db) =>
    db.activityItem.findMany({ where: { subjectKey }, orderBy: { memberId: "asc" } }),
  );

describe("ConversationMovedFromDmNotification", () => {
  it.effect(
    "puts the moved conversation in a bystander's Activity as unread without a push, and nothing for the movers",
    () =>
      Effect.gen(function* () {
        const db = yield* PrismaService;
        const webPush = yield* WebPushTest;

        yield* subscribeAustin;
        const { moveRequestId, postId, subjectKey } = yield* moveIntoAllHands(2);
        const team = yield* db.team.findUniqueOrThrow({ where: { id: ALL_HANDS_TEAM_ID } });
        const requester = yield* db.member.findUniqueOrThrow({
          where: { id: BRUNO_MEMBER_ID },
          select: { user: { select: { firstName: true } } },
        });

        yield* runMoved({ moveRequestId, mentionedMemberIds: [] });

        const rows = yield* movedRows;

        expect(rows).toMatchObject([
          {
            memberId: AUSTIN_MEMBER_ID,
            subject: `${requester.user.firstName} moved “${TITLE}” into ${team.emoji}${team.name}`,
            body: "Standup line 1",
            readKeys: [NotificationKeys.post(postId)],
            deleteKeys: [NotificationKeys.team(ALL_HANDS_TEAM_ID), NotificationKeys.post(postId)],
            redirectUrl: getReplyPermalink({
              origin: appUrl,
              parentReplyId: null,
              postId,
              replyId: movedCommentId(postId, 0),
              teamSlug: team.slug,
            }),
          },
        ]);
        expect(yield* itemsOn(subjectKey)).toMatchObject([
          {
            memberId: AUSTIN_MEMBER_ID,
            subjectKind: "conversation",
            subjectId: postId,
            circleId: ALL_HANDS_TEAM_ID,
            title: TITLE,
            tier: "worthKnowing",
            reason: "movedFromDm",
            reasonActorId: BRUNO_MEMBER_ID,
            primaryVerb: null,
            target: movedCommentId(postId, 0),
            state: "new",
            hasOpenRequest: false,
          },
        ]);
        expect(yield* webPush.getSentNotifications).toHaveLength(0);
      }).pipe(Effect.provide(MovedTestLayer)),
    { timeout: 60_000 },
  );

  it.effect(
    "makes one item per person however many messages moved, and reads it when they open it",
    () =>
      Effect.gen(function* () {
        const { moveRequestId, subjectKey } = yield* moveIntoAllHands(10);

        yield* runMoved({ moveRequestId, mentionedMemberIds: [] });

        expect(yield* movedRows).toHaveLength(1);
        expect(yield* itemsOn(subjectKey)).toMatchObject([
          { memberId: AUSTIN_MEMBER_ID, reason: "movedFromDm", state: "new" },
        ]);

        const [moved] = yield* itemsOn(subjectKey);

        yield* applyActivityActs([
          {
            _tag: "readThrough",
            memberId: AUSTIN_MEMBER_ID,
            subject: { kind: "conversation", id: subjectKey.slice("conversation:".length) },
            position: null,
            at: moved?.lastEventAt.getTime() ?? 0,
          },
        ]);

        expect(yield* itemsOn(subjectKey)).toMatchObject([
          { memberId: AUSTIN_MEMBER_ID, state: "seen", hasOpenRequest: false },
        ]);
      }).pipe(Effect.provide(MovedTestLayer)),
    { timeout: 60_000 },
  );

  it.effect(
    "keeps the item but sends no push to someone watching the circle's chat",
    () =>
      Effect.gen(function* () {
        const webPush = yield* WebPushTest;

        yield* subscribeAustin;
        const { moveRequestId, subjectKey } = yield* moveIntoAllHands(2);
        const now = yield* Clock.currentTimeMillis;

        yield* runRedisCommand((redis) =>
          redis.zadd(
            circleChatViewingRedisKey(ALL_HANDS_TEAM_ID),
            now,
            `${AUSTIN_MEMBER_ID}:connection-1`,
          ),
        );
        yield* runMoved({ moveRequestId, mentionedMemberIds: [] });

        expect(yield* movedRows).toMatchObject([{ memberId: AUSTIN_MEMBER_ID }]);
        expect(yield* itemsOn(subjectKey)).toMatchObject([
          { memberId: AUSTIN_MEMBER_ID, reason: "movedFromDm", state: "new" },
        ]);
        expect(yield* webPush.getSentNotifications).toStrictEqual([]);
      }).pipe(Effect.provide(MovedTestLayer)),
    { timeout: 60_000 },
  );

  it.effect(
    "sends a member who muted the circle no item and no push",
    () =>
      Effect.gen(function* () {
        const db = yield* PrismaService;
        const webPush = yield* WebPushTest;

        yield* subscribeAustin;
        yield* db.teamMember.update({
          where: austinInAllHands,
          data: { notificationsMutedAt: new Date(AT), notificationsMutedUntil: null },
        });
        const { moveRequestId, subjectKey } = yield* moveIntoAllHands(2);

        yield* runMoved({ moveRequestId, mentionedMemberIds: [] });

        expect(yield* movedRows).toStrictEqual([]);
        expect(yield* itemsOn(subjectKey)).toStrictEqual([]);
        expect(yield* webPush.getSentNotifications).toStrictEqual([]);
      }).pipe(Effect.provide(MovedTestLayer)),
    { timeout: 60_000 },
  );

  it.effect(
    "sends nothing for a move that was never approved",
    () =>
      Effect.gen(function* () {
        const db = yield* PrismaService;

        const { moveRequestId } = yield* moveIntoAllHands(2);

        yield* db.dmMoveRequest.update({
          where: { id: moveRequestId },
          data: { status: "declined" },
        });
        yield* runMoved({ moveRequestId, mentionedMemberIds: [] });

        expect(yield* movedRows).toStrictEqual([]);
      }).pipe(Effect.provide(MovedTestLayer)),
    { timeout: 60_000 },
  );
});

describe("a person mentioned in a moved message", () => {
  it.effect(
    "gets the mention as their one item, because the move leaves them out",
    () =>
      Effect.gen(function* () {
        const webPush = yield* WebPushTest;

        yield* subscribeAustin;
        const { moveRequestId, postId, subjectKey } = yield* moveIntoAllHands(3);
        const mentioningCopy = movedCommentId(postId, 1);

        expect(
          yield* resolveCommentMentionRecipients({
            commentId: mentioningCopy,
            mentionedMemberId: AUSTIN_MEMBER_ID,
            actorId: FABIA_MEMBER_ID,
          }),
        ).toStrictEqual([AUSTIN_MEMBER_ID]);

        const mentionSignals = yield* commentMentionSignals({
          payload: { commentId: mentioningCopy },
          context: {},
          memberIds: [AUSTIN_MEMBER_ID],
        });

        yield* createNotifications(
          [AUSTIN_MEMBER_ID],
          {
            notificationType: MENTION_NOTIFICATION,
            tags: ["circles", "posts", "mentions"],
            deleteKeys: [NotificationKeys.post(postId), NotificationKeys.reply(mentioningCopy)],
            readKeys: [NotificationKeys.post(postId)],
            subject: "Fabia mentioned you in a reply to Standup plan",
            body: "Standup line 2",
            data: { circleId: ALL_HANDS_TEAM_ID, postId, replyId: mentioningCopy },
          },
          { activitySignals: mentionSignals },
        );
        yield* runMoved({ moveRequestId, mentionedMemberIds: [AUSTIN_MEMBER_ID] });

        expect(yield* movedRows).toStrictEqual([]);
        expect(yield* itemsOn(subjectKey)).toMatchObject([
          {
            memberId: AUSTIN_MEMBER_ID,
            tier: "needsYou",
            reason: "mentioned",
            target: mentioningCopy,
          },
        ]);
        expect(yield* webPush.getSentNotifications).toHaveLength(1);
      }).pipe(Effect.provide(MovedTestLayer)),
    { timeout: 60_000 },
  );

  it.effect(
    "gets nothing when they aren't in the circle the messages moved to",
    () =>
      Effect.gen(function* () {
        const db = yield* PrismaService;

        yield* db.teamMember.update({ where: austinInAllHands, data: { disabled: true } });
        const { moveRequestId, postId, subjectKey } = yield* moveIntoAllHands(2);

        expect(
          yield* resolveCommentMentionRecipients({
            commentId: movedCommentId(postId, 0),
            mentionedMemberId: AUSTIN_MEMBER_ID,
            actorId: BRUNO_MEMBER_ID,
          }),
        ).toStrictEqual([]);

        yield* runMoved({ moveRequestId, mentionedMemberIds: [AUSTIN_MEMBER_ID] });

        expect(yield* movedRows).toStrictEqual([]);
        expect(yield* itemsOn(subjectKey)).toStrictEqual([]);
      }).pipe(Effect.provide(MovedTestLayer)),
    { timeout: 60_000 },
  );
});
