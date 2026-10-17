import { describe, expect, it } from "@effect/vitest";
import { createId } from "@paralleldrive/cuid2";
import {
  ALL_HANDS_MEMBER_TEAM_MEMBER_ID,
  ALL_HANDS_OWNER_TEAM_MEMBER_ID,
  ALL_HANDS_TEAM_ID,
  BRUNO_MEMBER_ID,
  FABIA_MEMBER_ID,
  FABIA_USER_ID,
  FRENS_TEAM_ID,
  PrismaService,
  REINTERSECT_ORG_ID,
} from "@reintersect/database";
import {
  teamHead,
  teamHeadSelect,
  teamMemberReadState,
  teamMemberReadStateSelect,
} from "@reintersect/database/turnState";
import { createUlid, ulidJustBefore, withUlidTimestamp } from "@reintersect/database/ulid";
import { NotificationKeys } from "@reintersect/effect/schema";
import { textDocument } from "@reintersect/tiptap/isomorphic";
import { Effect, Equal, Exit } from "effect";
import { BRUNO_CTX, createAllDbsLayer, runMutator } from "#__test__/index";
import { InvalidArgumentException } from "#effect/errors";
import {
  circleChatClientMutators,
  postClientMutators,
  teamClientMutators,
  teamMemberClientMutators,
} from "#mutations/index";

const createConversation = Effect.fn("test.createConversation")(function* () {
  const postId = createId();
  const createdAt = Date.now();
  const eventId = createUlid(createdAt);

  yield* runMutator(postClientMutators.create, {
    args: {
      id: postId,
      teamSlug: "all-hands",
      title: textDocument("Launch plan"),
      content: textDocument("Kick-off notes"),
      createdAt,
      eventId,
    },
    ctx: BRUNO_CTX,
  });

  return { postId, eventId };
});

const sendArgs = (postId?: string) => {
  const createdAt = Date.now();

  return {
    teamId: ALL_HANDS_TEAM_ID,
    id: createId(),
    eventId: createUlid(createdAt),
    createdAt,
    content: textDocument("Shall we ship on Friday?"),
    postId,
    postSubscriberId: postId === undefined ? undefined : createId(),
  };
};

describe("[zero.client] circleChat.send", () => {
  it.effect(
    "writes an unfiled message as a pending chat row with its stream entry",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;
        const args = sendArgs();

        yield* runMutator(circleChatClientMutators.send, { args, ctx: BRUNO_CTX });

        const message = yield* db.teamMessageBoardPostComment.findUniqueOrThrow({
          where: { id: args.id },
        });
        const entry = yield* db.circleStreamEntry.findUniqueOrThrow({
          where: { id: args.eventId },
        });
        const team = teamHead(
          yield* db.team.findUniqueOrThrow({
            where: { id: ALL_HANDS_TEAM_ID },
            select: teamHeadSelect,
          }),
        );

        expect(message).toMatchObject({
          postId: null,
          teamId: ALL_HANDS_TEAM_ID,
          filing: "pending",
          authorId: BRUNO_MEMBER_ID,
        });
        expect(entry).toMatchObject({
          kind: "message",
          messageId: args.id,
          teamId: ALL_HANDS_TEAM_ID,
        });
        expect(team.latestStreamEntryId).toBe(args.eventId);
        expect(
          yield* db.teamMessageBoardPostEvent.findUnique({ where: { replyId: args.id } }),
        ).toBeNull();
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );

  it.effect(
    "files a pane reply explicitly through the reply path",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;
        const { postId, eventId: feedEventId } = yield* createConversation();
        const args = sendArgs(postId);

        yield* runMutator(circleChatClientMutators.send, { args, ctx: BRUNO_CTX });

        const message = yield* db.teamMessageBoardPostComment.findUniqueOrThrow({
          where: { id: args.id },
        });
        const event = yield* db.teamMessageBoardPostEvent.findUniqueOrThrow({
          where: { replyId: args.id },
        });
        const counts = yield* db.teamMessageBoardPostCounts.findUniqueOrThrow({
          where: { id: postId },
        });
        const card = yield* db.conversationCard.findUniqueOrThrow({ where: { id: postId } });
        const anchor = yield* db.circleStreamEntry.findUniqueOrThrow({ where: { postId } });
        const participant = yield* db.conversationMember.findUniqueOrThrow({
          where: { postId_memberId: { postId, memberId: BRUNO_MEMBER_ID } },
        });

        expect(message).toMatchObject({ postId, teamId: ALL_HANDS_TEAM_ID, filing: "explicit" });
        expect(event).toMatchObject({
          id: args.eventId,
          rootPostId: postId,
          sortPath: args.eventId,
        });
        expect(counts.commentCount).toBe(1);
        expect(card.lastMessageAt.getTime()).toBe(args.createdAt);
        expect(anchor.id).toBe(ulidJustBefore(feedEventId));
        expect(participant).toMatchObject({ participant: true, messageCount: 2 });
        expect(
          yield* db.circleStreamEntry.findUnique({ where: { messageId: args.id } }),
        ).toMatchObject({ id: args.eventId, kind: "message" });
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );

  it.effect(
    "refuses to file a message into a merged conversation",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;
        const { postId: source } = yield* createConversation();
        const { postId: target } = yield* createConversation();

        yield* runMutator(circleChatClientMutators.mergeConversations, {
          args: {
            teamId: ALL_HANDS_TEAM_ID,
            sourcePostId: source,
            targetPostId: target,
            correctionId: createId(),
          },
          ctx: BRUNO_CTX,
        });

        const args = sendArgs(source);
        const sent = yield* runMutator(circleChatClientMutators.send, {
          args,
          ctx: BRUNO_CTX,
        }).pipe(Effect.exit);

        expect(
          Equal.equals(
            sent,
            Exit.fail(
              new InvalidArgumentException({
                message: "That conversation was merged into another one",
                argumentName: "postId",
              }),
            ),
          ),
        ).toBe(true);
        expect(
          yield* db.teamMessageBoardPostComment.findUnique({ where: { id: args.id } }),
        ).toBeNull();
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );

  it.effect(
    "moves the read watermark forward only",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;
        const older = sendArgs();
        const newerAt = older.createdAt + 1000;
        const newer = { ...sendArgs(), createdAt: newerAt, eventId: createUlid(newerAt) };

        yield* runMutator(circleChatClientMutators.send, { args: older, ctx: BRUNO_CTX });
        yield* runMutator(circleChatClientMutators.send, { args: newer, ctx: BRUNO_CTX });
        yield* runMutator(circleChatClientMutators.markRead, {
          args: { teamId: ALL_HANDS_TEAM_ID, entryId: newer.eventId },
          ctx: BRUNO_CTX,
        });
        yield* runMutator(circleChatClientMutators.markRead, {
          args: { teamId: ALL_HANDS_TEAM_ID, entryId: older.eventId },
          ctx: BRUNO_CTX,
        });

        const teamMember = yield* db.teamMember.findFirstOrThrow({
          where: { teamId: ALL_HANDS_TEAM_ID, memberId: BRUNO_MEMBER_ID },
          select: teamMemberReadStateSelect,
        });

        expect(teamMemberReadState(teamMember).chatReadEntryId).toBe(newer.eventId);
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );

  it.effect(
    "reads only up to the circle's own latest entry",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;
        const hands = sendArgs();
        const frens = { ...sendArgs(), teamId: FRENS_TEAM_ID };
        const markRead = (entryId: string) =>
          runMutator(circleChatClientMutators.markRead, {
            args: { teamId: ALL_HANDS_TEAM_ID, entryId },
            ctx: BRUNO_CTX,
          });
        const readEntry = db.teamMember
          .findFirstOrThrow({
            where: { teamId: ALL_HANDS_TEAM_ID, memberId: BRUNO_MEMBER_ID },
            select: teamMemberReadStateSelect,
          })
          .pipe(Effect.map((row) => teamMemberReadState(row).chatReadEntryId));

        yield* runMutator(circleChatClientMutators.send, { args: hands, ctx: BRUNO_CTX });
        yield* runMutator(circleChatClientMutators.send, { args: frens, ctx: BRUNO_CTX });

        yield* markRead(frens.eventId);
        yield* markRead(createUlid(hands.createdAt + 60_000));

        expect(yield* readEntry).toBeNull();

        yield* markRead(hands.eventId);

        expect(yield* readEntry).toBe(hands.eventId);
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );
});

const sendAt = Effect.fn("test.sendAt")(function* (createdAt: number, postId?: string) {
  const args = { ...sendArgs(postId), createdAt, eventId: createUlid(createdAt) };

  yield* runMutator(circleChatClientMutators.send, { args, ctx: BRUNO_CTX });

  return args;
});

describe("[zero.client] circleChat.send behind the circle's latest entry", () => {
  it.effect(
    "places a message from a sender whose clock is behind after the circle's latest entry",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;
        const now = Date.now();
        const latest = yield* sendAt(now + 60_000);
        const behind = yield* sendAt(now);

        const entry = yield* db.circleStreamEntry.findUniqueOrThrow({
          where: { messageId: behind.id },
        });
        const message = yield* db.teamMessageBoardPostComment.findUniqueOrThrow({
          where: { id: behind.id },
        });
        const team = teamHead(
          yield* db.team.findUniqueOrThrow({
            where: { id: ALL_HANDS_TEAM_ID },
            select: teamHeadSelect,
          }),
        );

        expect(entry.id).toBe(withUlidTimestamp(behind.eventId, now + 60_001));
        expect(entry.id > latest.eventId).toBe(true);
        expect(entry.createdAt.getTime()).toBe(now + 60_001);
        expect(message.createdAt.getTime()).toBe(now + 60_001);
        expect(team.latestStreamEntryId).toBe(entry.id);
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );

  it.effect(
    "keeps the requested entry for a sender whose clock is ahead of the circle",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;
        const now = Date.now();

        yield* sendAt(now);

        const ahead = yield* sendAt(now + 60_000);
        const entry = yield* db.circleStreamEntry.findUniqueOrThrow({
          where: { messageId: ahead.id },
        });

        expect(entry.id).toBe(ahead.eventId);
        expect(entry.createdAt.getTime()).toBe(ahead.createdAt);
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );
});

const flagUnread = Effect.fn("test.flagUnread")(function* (postId: string, teamMemberId: string) {
  const db = yield* PrismaService;

  yield* db.teamMessageBoardPostSubscriber.upsert({
    where: { postId_teamMemberId: { postId, teamMemberId } },
    create: { id: createId(), postId, teamMemberId, hasUnreadActivity: true },
    update: { hasUnreadActivity: true },
  });
});

const readStateOf = (postId: string, teamMemberId: string) =>
  Effect.flatMap(PrismaService, (db) =>
    db.teamMessageBoardPostSubscriber.findUniqueOrThrow({
      where: { postId_teamMemberId: { postId, teamMemberId } },
      select: { hasUnreadActivity: true, lastSeenActivityId: true },
    }),
  );

const markReadTo = (entryId: string) =>
  runMutator(circleChatClientMutators.markRead, {
    args: { teamId: ALL_HANDS_TEAM_ID, entryId },
    ctx: BRUNO_CTX,
  });

describe("[zero.client] circleChat.send and the sender's read marker", () => {
  const readEntry = Effect.flatMap(PrismaService, (db) =>
    db.teamMember
      .findFirstOrThrow({
        where: { teamId: ALL_HANDS_TEAM_ID, memberId: BRUNO_MEMBER_ID },
        select: teamMemberReadStateSelect,
      })
      .pipe(Effect.map((row) => teamMemberReadState(row).chatReadEntryId)),
  );

  it.effect(
    "keeps a sender who was caught up caught up after their own message",
    Effect.fn(
      function* () {
        const now = Date.now();
        const first = yield* sendAt(now + 60_000);

        yield* markReadTo(first.eventId);

        const second = yield* sendAt(now + 120_000);

        expect(yield* readEntry).toBe(second.eventId);
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );

  it.effect(
    "leaves a sender who is behind, or has never read the chat, where they were",
    Effect.fn(
      function* () {
        const now = Date.now();
        const fabia = {
          memberId: FABIA_MEMBER_ID,
          orgId: REINTERSECT_ORG_ID,
          userId: FABIA_USER_ID,
        };
        const first = yield* sendAt(now + 60_000);

        expect(yield* readEntry).toBeNull();

        yield* markReadTo(first.eventId);

        const fromFabia = {
          ...sendArgs(),
          createdAt: now + 120_000,
          eventId: createUlid(now + 120_000),
        };

        yield* runMutator(circleChatClientMutators.send, { args: fromFabia, ctx: fabia });
        yield* sendAt(now + 180_000);

        expect(yield* readEntry).toBe(first.eventId);
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );
});

describe("[zero.client] circleChat.markRead conversations", () => {
  it.effect(
    "marks a conversation and its notifications read once the watermark passes its newest message",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;
        const now = Date.now();
        const notificationId = createId();
        const { postId } = yield* createConversation();
        const reply = yield* sendAt(now + 60_000, postId);

        yield* flagUnread(postId, ALL_HANDS_OWNER_TEAM_MEMBER_ID);
        yield* db.notification.create({
          data: {
            id: notificationId,
            body: "Unread post activity",
            data: {},
            memberId: BRUNO_MEMBER_ID,
            notificationType: "new-post-activity",
            readKeys: [NotificationKeys.post(postId)],
          },
        });
        yield* markReadTo(reply.eventId);

        expect(yield* readStateOf(postId, ALL_HANDS_OWNER_TEAM_MEMBER_ID)).toStrictEqual({
          hasUnreadActivity: false,
          lastSeenActivityId: reply.eventId,
        });
        expect(
          yield* db.notification.findUniqueOrThrow({
            where: { id: notificationId },
            select: { isRead: true },
          }),
        ).toStrictEqual({ isRead: true });
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );

  it.effect(
    "keeps a conversation unread while it has a message after the watermark",
    Effect.fn(
      function* () {
        const now = Date.now();
        const older = yield* createConversation();
        const newer = yield* createConversation();
        const first = yield* sendAt(now + 60_000, older.postId);
        const second = yield* sendAt(now + 120_000, newer.postId);

        yield* flagUnread(older.postId, ALL_HANDS_OWNER_TEAM_MEMBER_ID);
        yield* flagUnread(newer.postId, ALL_HANDS_OWNER_TEAM_MEMBER_ID);
        yield* markReadTo(first.eventId);

        expect(yield* readStateOf(older.postId, ALL_HANDS_OWNER_TEAM_MEMBER_ID)).toMatchObject({
          hasUnreadActivity: false,
        });
        expect(yield* readStateOf(newer.postId, ALL_HANDS_OWNER_TEAM_MEMBER_ID)).toMatchObject({
          hasUnreadActivity: true,
        });

        yield* markReadTo(second.eventId);

        expect(yield* readStateOf(newer.postId, ALL_HANDS_OWNER_TEAM_MEMBER_ID)).toMatchObject({
          hasUnreadActivity: false,
        });
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );

  it.effect(
    "counts a conversation whose anchor is its only chat entry as read",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;
        const now = Date.now();
        const { postId } = yield* createConversation();
        const later = yield* sendAt(now + 60_000);

        yield* flagUnread(postId, ALL_HANDS_OWNER_TEAM_MEMBER_ID);
        yield* markReadTo(later.eventId);

        expect(yield* db.circleStreamEntry.findUnique({ where: { postId } })).toMatchObject({
          kind: "conversation",
        });
        expect(yield* readStateOf(postId, ALL_HANDS_OWNER_TEAM_MEMBER_ID)).toMatchObject({
          hasUnreadActivity: false,
        });
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );

  it.effect(
    "leaves another member's flag and another circle's conversations alone",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;
        const now = Date.now();
        const frensPostId = createId();
        const { postId } = yield* createConversation();
        const reply = yield* sendAt(now + 60_000, postId);
        const frensMember = yield* db.teamMember.findFirstOrThrow({
          where: { teamId: FRENS_TEAM_ID, memberId: BRUNO_MEMBER_ID },
          select: { id: true },
        });

        yield* db.teamMessageBoardPost.create({
          data: {
            id: frensPostId,
            teamId: FRENS_TEAM_ID,
            authorId: BRUNO_MEMBER_ID,
            title: {},
            content: {},
          },
        });
        yield* flagUnread(postId, ALL_HANDS_OWNER_TEAM_MEMBER_ID);
        yield* flagUnread(postId, ALL_HANDS_MEMBER_TEAM_MEMBER_ID);
        yield* flagUnread(frensPostId, frensMember.id);
        yield* markReadTo(reply.eventId);

        expect(yield* readStateOf(postId, ALL_HANDS_OWNER_TEAM_MEMBER_ID)).toMatchObject({
          hasUnreadActivity: false,
        });
        expect(yield* readStateOf(postId, ALL_HANDS_MEMBER_TEAM_MEMBER_ID)).toMatchObject({
          hasUnreadActivity: true,
        });
        expect(yield* readStateOf(frensPostId, frensMember.id)).toMatchObject({
          hasUnreadActivity: true,
        });
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );

  it.effect(
    "leaves every flag in a circle that is set to conversations only",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;
        const now = Date.now();
        const { postId } = yield* createConversation();
        const reply = yield* sendAt(now + 60_000, postId);

        yield* flagUnread(postId, ALL_HANDS_OWNER_TEAM_MEMBER_ID);
        yield* db.team.update({ where: { id: ALL_HANDS_TEAM_ID }, data: { kind: "posts" } });
        yield* markReadTo(reply.eventId);

        expect(yield* readStateOf(postId, ALL_HANDS_OWNER_TEAM_MEMBER_ID)).toMatchObject({
          hasUnreadActivity: true,
        });
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );

  it.effect(
    "leaves a row left behind by a conversation that now lives in another circle",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;
        const now = Date.now();
        const movedPostId = createId();
        const notificationId = createId();
        const { postId } = yield* createConversation();
        const reply = yield* sendAt(now + 60_000, postId);

        yield* db.teamMessageBoardPost.create({
          data: {
            id: movedPostId,
            teamId: FRENS_TEAM_ID,
            authorId: BRUNO_MEMBER_ID,
            title: {},
            content: {},
          },
        });
        yield* flagUnread(movedPostId, ALL_HANDS_OWNER_TEAM_MEMBER_ID);
        yield* db.notification.create({
          data: {
            id: notificationId,
            body: "Unread post activity",
            data: {},
            memberId: BRUNO_MEMBER_ID,
            notificationType: "new-post-activity",
            readKeys: [NotificationKeys.post(movedPostId)],
          },
        });
        yield* markReadTo(reply.eventId);

        expect(yield* readStateOf(movedPostId, ALL_HANDS_OWNER_TEAM_MEMBER_ID)).toMatchObject({
          hasUnreadActivity: true,
        });
        expect(
          yield* db.notification.findUniqueOrThrow({
            where: { id: notificationId },
            select: { isRead: true },
          }),
        ).toStrictEqual({ isRead: false });
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );

  it.effect(
    "reads nothing once the reader is no longer in the circle",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;

        const sent = yield* sendAt(Date.now());
        const watermark = db.teamMember
          .findUniqueOrThrow({
            where: { id: ALL_HANDS_OWNER_TEAM_MEMBER_ID },
            select: teamMemberReadStateSelect,
          })
          .pipe(Effect.map(teamMemberReadState));

        yield* db.teamMember.update({
          where: { id: ALL_HANDS_OWNER_TEAM_MEMBER_ID },
          data: { disabled: true },
        });

        const before = yield* watermark;

        yield* markReadTo(sent.eventId);

        expect(yield* watermark).toStrictEqual(before);
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );
});

describe("[zero.client] circleChat.send in a brand new circle", () => {
  it.effect(
    "keeps the first sender caught up and shows the message unread to the members they added",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;
        const teamId = createId();
        const createdAt = Date.now();
        const sentAt = createdAt + 1000;
        const message = {
          teamId,
          id: createId(),
          eventId: createUlid(sentAt),
          createdAt: sentAt,
          content: textDocument("First one in here"),
          postId: undefined,
          postSubscriberId: undefined,
        };
        const markerOf = (memberId: string) =>
          db.teamMember
            .findFirstOrThrow({ where: { teamId, memberId }, select: teamMemberReadStateSelect })
            .pipe(Effect.map((row) => teamMemberReadState(row).chatReadEntryId));

        yield* runMutator(teamClientMutators.create, {
          args: {
            createdAt,
            id: teamId,
            teamMemberId: createId(),
            name: "Launch Room",
            slug: "launch-room",
            emoji: "🚀",
            visibility: "private",
          },
          ctx: BRUNO_CTX,
        });
        yield* runMutator(teamMemberClientMutators.batchAdd, {
          args: {
            createdAt,
            slug: "launch-room",
            members: [{ id: createId(), memberId: FABIA_MEMBER_ID, role: "member" }],
          },
          ctx: BRUNO_CTX,
        });
        yield* runMutator(circleChatClientMutators.send, { args: message, ctx: BRUNO_CTX });

        const latest = yield* db.team
          .findUniqueOrThrow({ where: { id: teamId }, select: teamHeadSelect })
          .pipe(Effect.map((row) => teamHead(row).latestStreamEntryId));
        const fabiaMarker = yield* markerOf(FABIA_MEMBER_ID);

        expect(latest).toBe(message.eventId);
        expect(yield* markerOf(BRUNO_MEMBER_ID)).toBe(message.eventId);
        expect(fabiaMarker).not.toBeNull();
        expect(message.eventId > (fabiaMarker ?? "")).toBe(true);
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );
});
