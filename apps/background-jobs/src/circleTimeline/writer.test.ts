import type { Prisma } from "@reintersect/database/generatedClient";
import { describe, expect, it } from "@effect/vitest";
import { PrismaService, PrismaTransactionClientService } from "@reintersect/database";
import { teamHead, teamHeadSelect } from "@reintersect/database/turnState";
import { decodeUlidTime, deterministicUlid, ulidJustBefore } from "@reintersect/database/ulid";
import { textDocument } from "@reintersect/tiptap/isomorphic";
import {
  BRUNO_MEMBER_ID,
  createAllDbsLayer,
  FABIA_MEMBER_ID,
  REINTERSECT_ORG_ID,
} from "@reintersect/zero/test";
import { Array, Effect, Layer, Match, TestClock } from "effect";
import { CircleTimelineWriter } from "#circleTimeline/writer";

const NOW = Date.parse("2026-09-28T12:00:00.000Z");
const TEAM_ID = "circle-timeline-team";

const minutesAgo = (minutes: number) => new Date(NOW - minutes * 60_000);

const testLayer = CircleTimelineWriter.DefaultWithoutDependencies.pipe(
  Layer.provideMerge(createAllDbsLayer({ seed: true })),
);

const setup = Effect.gen(function* () {
  const db = yield* PrismaService;

  yield* TestClock.setTime(NOW);
  yield* db.team.create({
    data: { id: TEAM_ID, name: "Launch", emoji: "🚀", slug: TEAM_ID, orgId: REINTERSECT_ORG_ID },
  });
});

const inTransaction = <A, E, R>(write: (tx: Prisma.TransactionClient) => Effect.Effect<A, E, R>) =>
  Effect.gen(function* () {
    const db = yield* PrismaService;

    return yield* db.$transaction(
      Effect.serviceOptional(PrismaTransactionClientService).pipe(
        Effect.orDie,
        Effect.flatMap(write),
      ),
    );
  });

const createConversation = (createdAt: Date, postId?: string) =>
  Effect.gen(function* () {
    const writer = yield* CircleTimelineWriter;

    return yield* inTransaction((tx) =>
      writer.createConversation({
        tx,
        teamId: TEAM_ID,
        authorActorId: BRUNO_MEMBER_ID,
        title: textDocument("Launch plan"),
        content: textDocument("Shipping on Thursday."),
        createdAt,
        postId,
      }),
    );
  });

interface ReplyOptions {
  readonly postId: string;
  readonly createdAt: Date;
  readonly text: string;
  readonly repliesToId?: string;
  readonly internal?: boolean;
  readonly commentId?: string;
  readonly eventId?: string;
}

const appendReply = ({ text, ...options }: ReplyOptions) =>
  Effect.gen(function* () {
    const writer = yield* CircleTimelineWriter;

    return yield* inTransaction((tx) =>
      writer.appendReply({
        tx,
        authorActorId: BRUNO_MEMBER_ID,
        content: textDocument(text),
        ...options,
      }),
    );
  });

const postUpdatedAt = (postId: string) =>
  Effect.flatMap(PrismaService, (db) =>
    db.teamMessageBoardPost.findUniqueOrThrow({
      where: { id: postId },
      select: { updatedAt: true },
    }),
  ).pipe(Effect.map(({ updatedAt }) => updatedAt));

const snapshot = (postId: string) =>
  Effect.gen(function* () {
    const db = yield* PrismaService;

    const { postCount, eventCount, latestActivityId } = teamHead(
      yield* db.team.findUniqueOrThrow({ where: { id: TEAM_ID }, select: teamHeadSelect }),
    );
    const team = { postCount, eventCount, latestActivityId };
    const post = yield* db.teamMessageBoardPost.findUnique({
      where: { id: postId },
      select: {
        createdAt: true,
        counts: {
          select: { commentCount: true, eventCount: true, appEventCount: true, updatedAt: true },
        },
      },
    });
    const feed = yield* db.teamMessageBoardEvent.findMany({
      where: { teamId: TEAM_ID },
      select: { id: true, postId: true, sortPath: true, activitySortPath: true },
    });
    const events = yield* db.teamMessageBoardPostEvent.findMany({
      where: { rootPostId: postId },
      orderBy: { sortPath: "asc" },
      select: { id: true, kind: true, parentId: true, sortPath: true, replyId: true },
    });
    const activity = yield* db.teamMessageBoardActivity.findMany({
      where: { teamId: TEAM_ID },
      orderBy: { id: "asc" },
      select: { id: true, postId: true, replyId: true, actorId: true, createdAt: true },
    });

    return { team, post, feed, events, activity };
  });

describe("CircleTimelineWriter", () => {
  it.effect("writes a conversation, two replies and a sub-reply", () =>
    Effect.gen(function* () {
      yield* setup;

      const post = yield* createConversation(minutesAgo(60));
      const first = yield* appendReply({
        postId: post.postId,
        createdAt: minutesAgo(50),
        text: "First",
      });
      const second = yield* appendReply({
        postId: post.postId,
        createdAt: minutesAgo(40),
        text: "Second",
      });
      const nested = yield* appendReply({
        postId: post.postId,
        createdAt: minutesAgo(30),
        text: "Nested",
        repliesToId: first.commentId,
      });
      const rows = yield* snapshot(post.postId);

      expect(post.postId).toBe(`launch-plan-${post.eventId.slice(-8).toLowerCase()}`);
      expect(post.createdAt).toEqual(minutesAgo(60));
      expect(Array.map([first, second, nested], ({ createdAt }) => createdAt)).toEqual([
        minutesAgo(50),
        minutesAgo(40),
        minutesAgo(30),
      ]);
      expect(rows.team).toEqual({
        postCount: 1,
        eventCount: 1,
        latestActivityId: nested.eventId,
      });
      expect(rows.post).toEqual({
        createdAt: minutesAgo(60),
        counts: { commentCount: 3, eventCount: 3, appEventCount: 0, updatedAt: nested.createdAt },
      });
      expect(yield* postUpdatedAt(post.postId)).toEqual(minutesAgo(60));
      expect(rows.feed).toEqual([
        {
          id: post.eventId,
          postId: post.postId,
          sortPath: post.eventId,
          activitySortPath: nested.eventId,
        },
      ]);
      expect(rows.events).toEqual([
        {
          id: first.eventId,
          kind: "reply",
          parentId: null,
          sortPath: first.eventId,
          replyId: first.commentId,
        },
        {
          id: nested.eventId,
          kind: "reply",
          parentId: first.eventId,
          sortPath: `${first.eventId}${nested.eventId}`,
          replyId: nested.commentId,
        },
        {
          id: second.eventId,
          kind: "reply",
          parentId: null,
          sortPath: second.eventId,
          replyId: second.commentId,
        },
      ]);
      expect(Array.map(rows.activity, ({ id, replyId }) => [id, replyId])).toEqual([
        [post.eventId, null],
        [first.eventId, first.commentId],
        [second.eventId, second.commentId],
        [nested.eventId, nested.commentId],
      ]);
      expect(Array.every(rows.activity, ({ actorId }) => actorId === BRUNO_MEMBER_ID)).toBe(true);
    }).pipe(Effect.provide(testLayer)),
  );

  it.effect("keeps latest activity monotone across out-of-order timestamps", () =>
    Effect.gen(function* () {
      yield* setup;

      const post = yield* createConversation(minutesAgo(10));
      const late = yield* appendReply({
        postId: post.postId,
        createdAt: minutesAgo(5),
        text: "Late",
      });
      const early = yield* appendReply({
        postId: post.postId,
        createdAt: minutesAgo(30),
        text: "Delivered after the late one",
      });
      const future = yield* appendReply({
        postId: post.postId,
        createdAt: new Date(NOW + 60_000),
        text: "From the future",
      });
      const older = yield* createConversation(minutesAgo(120));
      const rows = yield* snapshot(post.postId);

      expect(early.eventId > late.eventId).toBe(true);
      expect(early.createdAt.getTime()).toBe(decodeUlidTime(late.eventId) + 1);
      expect(future.createdAt.getTime()).toBe(NOW);
      expect(older.eventId > future.eventId).toBe(true);
      expect(rows.team.latestActivityId).toBe(older.eventId);
      expect(rows.team.postCount).toBe(2);
      expect(
        Array.map(rows.activity, ({ id }) => id),
        "activity ids ascend in write order",
      ).toEqual([post.eventId, late.eventId, early.eventId, future.eventId, older.eventId]);
    }).pipe(Effect.provide(testLayer)),
  );

  it.effect("honours caller-minted ids and persists internal replies", () =>
    Effect.gen(function* () {
      const db = yield* PrismaService;

      yield* setup;

      const post = yield* createConversation(minutesAgo(20), "launch-plan-abcd1234");
      const createdAt = minutesAgo(15);
      const eventId = deterministicUlid(createdAt.getTime(), "connect-delivery-1");
      const reply = yield* appendReply({
        postId: post.postId,
        createdAt,
        text: "Members only",
        internal: true,
        commentId: "connect-reply-1",
        eventId,
      });
      const comment = yield* db.teamMessageBoardPostComment.findUniqueOrThrow({
        where: { id: "connect-reply-1" },
        select: { internal: true, createdAt: true },
      });

      expect(post.postId).toBe("launch-plan-abcd1234");
      expect(reply).toEqual({ commentId: "connect-reply-1", eventId, createdAt });
      expect(comment).toEqual({ internal: true, createdAt });
    }).pipe(Effect.provide(testLayer)),
  );

  it.effect("rejects invalid ids and reply targets", () =>
    Effect.gen(function* () {
      yield* setup;

      const invalidPostId = yield* Effect.flip(createConversation(minutesAgo(20), "nope"));
      const post = yield* createConversation(minutesAgo(20));
      const mismatchedEventId = yield* Effect.flip(
        appendReply({
          postId: post.postId,
          createdAt: minutesAgo(10),
          text: "Mismatch",
          eventId: deterministicUlid(minutesAgo(11).getTime(), "mismatch"),
        }),
      );
      const top = yield* appendReply({
        postId: post.postId,
        createdAt: minutesAgo(9),
        text: "Top",
      });
      const nested = yield* appendReply({
        postId: post.postId,
        createdAt: minutesAgo(8),
        text: "Nested",
        repliesToId: top.commentId,
      });
      const tooDeep = yield* Effect.flip(
        appendReply({
          postId: post.postId,
          createdAt: minutesAgo(7),
          text: "Too deep",
          repliesToId: nested.commentId,
        }),
      );
      const missingPost = yield* Effect.flip(
        appendReply({ postId: "missing-post", createdAt: minutesAgo(6), text: "Lost" }),
      );

      expect(invalidPostId._tag).toBe("AssertPostIdValidError");
      expect(mismatchedEventId._tag).toBe("CircleTimelineInvalidEventIdError");
      expect(tooDeep._tag).toBe("CircleTimelineInvalidReplyTargetError");
      expect(missingPost._tag).toBe("CircleTimelinePostNotFoundError");
    }).pipe(Effect.provide(testLayer)),
  );

  it.effect("edits a conversation and a reply", () =>
    Effect.gen(function* () {
      const db = yield* PrismaService;
      const writer = yield* CircleTimelineWriter;

      yield* setup;

      const post = yield* createConversation(minutesAgo(20));
      const reply = yield* appendReply({
        postId: post.postId,
        createdAt: minutesAgo(10),
        text: "Before",
      });
      const editedAt = minutesAgo(1);

      yield* inTransaction((tx) =>
        writer.editConversation({
          tx,
          postId: post.postId,
          content: textDocument("Shipping on Friday."),
          editedAt,
        }),
      );
      yield* inTransaction((tx) =>
        writer.editReply({
          tx,
          commentId: reply.commentId,
          content: textDocument("After"),
          editedAt,
        }),
      );

      const edited = yield* db.teamMessageBoardPost.findUniqueOrThrow({
        where: { id: post.postId },
        select: { title: true, content: true, editedAt: true },
      });
      const editedReply = yield* db.teamMessageBoardPostComment.findUniqueOrThrow({
        where: { id: reply.commentId },
        select: { content: true, editedAt: true },
      });

      expect(edited).toEqual({
        title: textDocument("Launch plan"),
        content: textDocument("Shipping on Friday."),
        editedAt,
      });
      expect(editedReply).toEqual({ content: textDocument("After"), editedAt });
    }).pipe(Effect.provide(testLayer)),
  );

  it.effect("renames a conversation without marking it edited or moving it", () =>
    Effect.gen(function* () {
      const db = yield* PrismaService;
      const writer = yield* CircleTimelineWriter;

      yield* setup;

      const post = yield* createConversation(minutesAgo(20));
      const before = yield* db.teamMessageBoardPost.findUniqueOrThrow({
        where: { id: post.postId },
        select: { updatedAt: true },
      });
      const counters = yield* snapshot(post.postId);

      yield* inTransaction((tx) =>
        writer.renameConversation({
          tx,
          postId: post.postId,
          title: textDocument("Thursday launch"),
        }),
      );

      const renamed = yield* db.teamMessageBoardPost.findUniqueOrThrow({
        where: { id: post.postId },
        select: { title: true, content: true, editedAt: true, updatedAt: true },
      });
      const missing = yield* Effect.flip(
        inTransaction((tx) =>
          writer.renameConversation({ tx, postId: "missing", title: textDocument("Nope") }),
        ),
      );

      expect(renamed).toEqual({
        title: textDocument("Thursday launch"),
        content: textDocument("Shipping on Thursday."),
        editedAt: null,
        updatedAt: before.updatedAt,
      });
      expect(yield* snapshot(post.postId)).toEqual(counters);
      expect(missing._tag).toBe("CircleTimelinePostNotFoundError");
    }).pipe(Effect.provide(testLayer)),
  );

  it.effect("tombstones a conversation and a reply in place without touching counters", () =>
    Effect.gen(function* () {
      const db = yield* PrismaService;
      const writer = yield* CircleTimelineWriter;

      yield* setup;

      const post = yield* createConversation(minutesAgo(20));
      const reply = yield* appendReply({
        postId: post.postId,
        createdAt: minutesAgo(10),
        text: "Before",
      });

      yield* db.teamMessageBoardPost.update({
        where: { id: post.postId },
        data: { aiGeneratedTitle: "Launch", aiGeneratedSummary: "Shipping on Thursday." },
      });

      const before = yield* snapshot(post.postId);
      const tombstone = textDocument("Deleted by Acme");

      yield* inTransaction((tx) =>
        writer.tombstoneConversation({
          tx,
          postId: post.postId,
          title: tombstone,
          content: tombstone,
        }),
      );
      yield* inTransaction((tx) =>
        writer.tombstoneReply({ tx, commentId: reply.commentId, content: tombstone }),
      );

      const tombstoned = yield* db.teamMessageBoardPost.findUniqueOrThrow({
        where: { id: post.postId },
        select: {
          title: true,
          content: true,
          editedAt: true,
          aiGeneratedTitle: true,
          aiGeneratedSummary: true,
          authorId: true,
        },
      });
      const tombstonedReply = yield* db.teamMessageBoardPostComment.findUniqueOrThrow({
        where: { id: reply.commentId },
        select: { content: true, editedAt: true, authorId: true },
      });

      expect(tombstoned).toEqual({
        title: tombstone,
        content: tombstone,
        editedAt: null,
        aiGeneratedTitle: null,
        aiGeneratedSummary: null,
        authorId: BRUNO_MEMBER_ID,
      });
      expect(tombstonedReply).toEqual({
        content: tombstone,
        editedAt: null,
        authorId: BRUNO_MEMBER_ID,
      });
      expect(yield* snapshot(post.postId)).toEqual(before);
    }).pipe(Effect.provide(testLayer)),
  );

  it.effect("deletes a reply subtree and a conversation with their counters", () =>
    Effect.gen(function* () {
      const db = yield* PrismaService;
      const writer = yield* CircleTimelineWriter;

      yield* setup;

      const post = yield* createConversation(minutesAgo(20));
      const top = yield* appendReply({
        postId: post.postId,
        createdAt: minutesAgo(10),
        text: "Top",
      });
      const kept = yield* appendReply({
        postId: post.postId,
        createdAt: minutesAgo(9),
        text: "Kept",
      });

      yield* appendReply({
        postId: post.postId,
        createdAt: minutesAgo(8),
        text: "Nested",
        repliesToId: top.commentId,
      });

      const beforeReply = yield* snapshot(post.postId);
      const updatedBeforeReply = yield* postUpdatedAt(post.postId);

      yield* inTransaction((tx) => writer.deleteReply({ tx, commentId: top.commentId }));

      const afterReply = yield* snapshot(post.postId);
      const comments = yield* db.teamMessageBoardPostComment.findMany({
        where: { postId: post.postId },
        select: { id: true },
      });

      expect(afterReply.post).toEqual({
        createdAt: beforeReply.post?.createdAt,
        counts: {
          commentCount: 1,
          eventCount: 1,
          appEventCount: 0,
          updatedAt: beforeReply.post?.counts?.updatedAt,
        },
      });
      expect(yield* postUpdatedAt(post.postId)).toEqual(updatedBeforeReply);
      expect(Array.map(afterReply.events, ({ replyId }) => replyId)).toEqual([kept.commentId]);
      expect(comments).toEqual([{ id: kept.commentId }]);

      yield* inTransaction((tx) => writer.deleteConversation({ tx, postId: post.postId }));

      const afterPost = yield* snapshot(post.postId);

      expect(afterPost.post).toBeNull();
      expect(afterPost.feed).toEqual([]);
      expect(afterPost.activity).toEqual([]);
      expect(afterPost.team).toMatchObject({ postCount: 0, eventCount: 0 });
    }).pipe(Effect.provide(testLayer)),
  );
});

const connectCircle = Effect.fn("test.connectCircle")(function* (
  other: "reintersect" | "slack" | "forum",
) {
  const db = yield* PrismaService;

  yield* db.teamConnection.create({ data: { id: "circle-timeline-connection", status: "active" } });
  yield* db.teamConnectionPeer.createMany({
    data: [
      {
        id: "circle-timeline-peer",
        connectionId: "circle-timeline-connection",
        kind: "reintersect",
        role: "host",
        status: "active",
        teamId: TEAM_ID,
        displayName: "Launch",
      },
      {
        id: "circle-timeline-other",
        connectionId: "circle-timeline-connection",
        kind: other === "forum" ? "discord" : other,
        role: "peer",
        status: "active",
        chatChannelKind: Match.value(other).pipe(
          Match.when("slack", () => "text" as const),
          Match.when("forum", () => "forum" as const),
          Match.orElse(() => null),
        ),
        displayName: "Other",
      },
    ],
  });
});

const surface = (postId: string) =>
  Effect.gen(function* () {
    const db = yield* PrismaService;

    const card = yield* db.conversationCard.findUnique({
      where: { id: postId },
      select: { titleText: true, titleSource: true, phase: true, lastMessageAt: true },
    });
    const members = yield* db.conversationMember.findMany({
      where: { postId },
      orderBy: { memberId: "asc" },
      select: { memberId: true, participant: true, messageCount: true, lastMessageAt: true },
    });
    const entries = yield* db.circleStreamEntry.findMany({
      where: { teamId: TEAM_ID },
      orderBy: { id: "asc" },
      select: { id: true, kind: true, postId: true, messageId: true },
    });
    const team = yield* db.team.findUniqueOrThrow({
      where: { id: TEAM_ID },
      select: teamHeadSelect,
    });

    return { card, members, entries, latestStreamEntryId: teamHead(team).latestStreamEntryId };
  });

describe("CircleTimelineWriter circle chat surface", () => {
  it.effect("gives a new conversation a card, its author and an anchor just before it", () =>
    Effect.gen(function* () {
      yield* setup;

      const post = yield* createConversation(minutesAgo(30));
      const rows = yield* surface(post.postId);
      const anchorId = ulidJustBefore(post.eventId);

      expect(rows.card).toEqual({
        titleText: "Launch plan",
        titleSource: "person",
        phase: "discussing",
        lastMessageAt: minutesAgo(30),
      });
      expect(rows.members).toEqual([
        {
          memberId: BRUNO_MEMBER_ID,
          participant: true,
          messageCount: 1,
          lastMessageAt: minutesAgo(30),
        },
      ]);
      expect(rows.entries).toEqual([
        { id: anchorId, kind: "conversation", postId: post.postId, messageId: null },
      ]);
      expect(rows.latestStreamEntryId).toBe(anchorId);
    }).pipe(Effect.provide(testLayer)),
  );

  it.effect("titles the card the way the app titles a conversation", () =>
    Effect.gen(function* () {
      const writer = yield* CircleTimelineWriter;

      yield* setup;

      const post = yield* inTransaction((tx) =>
        writer.createConversation({
          tx,
          teamId: TEAM_ID,
          authorActorId: BRUNO_MEMBER_ID,
          title: {
            type: "doc",
            content: [
              {
                type: "paragraph",
                content: [
                  { type: "text", text: "Ask " },
                  { type: "mention", attrs: { id: FABIA_MEMBER_ID, text: "Fabia" } },
                  { type: "text", text: " about pricing" },
                ],
              },
            ],
          },
          content: textDocument("Shipping on Thursday."),
          createdAt: minutesAgo(30),
        }),
      );
      const rows = yield* surface(post.postId);

      expect(rows.card).toMatchObject({
        titleText: "Ask @Fabia about pricing",
        titleSource: "person",
      });
    }).pipe(Effect.provide(testLayer)),
  );

  it.effect("keeps the conversations of a circle connected to a Discord forum off the stream", () =>
    Effect.gen(function* () {
      yield* setup;
      yield* connectCircle("forum");

      const post = yield* createConversation(minutesAgo(30));
      const rows = yield* surface(post.postId);

      expect(rows.card?.phase).toBe("discussing");
      expect(rows.entries).toEqual([]);
      expect(rows.latestStreamEntryId).toBeNull();
    }).pipe(Effect.provide(testLayer)),
  );

  it.effect("anchors the conversations of a circle shared with another workspace", () =>
    Effect.gen(function* () {
      yield* setup;
      yield* connectCircle("reintersect");

      const post = yield* createConversation(minutesAgo(30));
      const rows = yield* surface(post.postId);

      expect(rows.entries).toEqual([
        {
          id: ulidJustBefore(post.eventId),
          kind: "conversation",
          postId: post.postId,
          messageId: null,
        },
      ]);
    }).pipe(Effect.provide(testLayer)),
  );

  it.effect("anchors the conversations of a circle connected only to a Slack channel", () =>
    Effect.gen(function* () {
      yield* setup;
      yield* connectCircle("slack");

      const post = yield* createConversation(minutesAgo(30));
      const rows = yield* surface(post.postId);

      expect(rows.entries).toEqual([
        {
          id: ulidJustBefore(post.eventId),
          kind: "conversation",
          postId: post.postId,
          messageId: null,
        },
      ]);
    }).pipe(Effect.provide(testLayer)),
  );

  it.effect("stamps replies with their circle and keeps the card's people current", () =>
    Effect.gen(function* () {
      const db = yield* PrismaService;
      const writer = yield* CircleTimelineWriter;

      yield* setup;

      const post = yield* createConversation(minutesAgo(30));
      const fabia = yield* inTransaction((tx) =>
        writer.appendReply({
          tx,
          postId: post.postId,
          authorActorId: FABIA_MEMBER_ID,
          content: textDocument("Thursday works."),
          createdAt: minutesAgo(20),
        }),
      );

      yield* appendReply({ postId: post.postId, createdAt: minutesAgo(10), text: "Locked." });
      yield* appendReply({
        postId: post.postId,
        createdAt: minutesAgo(5),
        text: "Internal note",
        internal: true,
      });

      const reply = yield* db.teamMessageBoardPostComment.findUniqueOrThrow({
        where: { id: fabia.commentId },
        select: { teamId: true, filing: true },
      });
      const rows = yield* surface(post.postId);

      expect(reply).toEqual({ teamId: TEAM_ID, filing: "explicit" });
      expect(rows.card?.lastMessageAt).toEqual(minutesAgo(10));
      expect(rows.members).toEqual([
        {
          memberId: BRUNO_MEMBER_ID,
          participant: true,
          messageCount: 2,
          lastMessageAt: minutesAgo(10),
        },
        {
          memberId: FABIA_MEMBER_ID,
          participant: true,
          messageCount: 1,
          lastMessageAt: minutesAgo(20),
        },
      ]);
    }).pipe(Effect.provide(testLayer)),
  );

  it.effect(
    "unfiles chat messages, keeping thread parents as inline replies, before deleting",
    () =>
      Effect.gen(function* () {
        const db = yield* PrismaService;
        const writer = yield* CircleTimelineWriter;

        yield* setup;

        const post = yield* createConversation(minutesAgo(30));
        const message = yield* appendReply({
          postId: post.postId,
          createdAt: minutesAgo(20),
          text: "Sent from the chat",
        });
        const threaded = yield* appendReply({
          postId: post.postId,
          createdAt: minutesAgo(15),
          text: "Threaded under it",
          repliesToId: message.commentId,
        });
        const legacy = yield* appendReply({
          postId: post.postId,
          createdAt: minutesAgo(10),
          text: "Only in the conversation",
        });
        const messageEntryId = deterministicUlid(minutesAgo(20).getTime(), "chat-message");
        const threadedEntryId = deterministicUlid(minutesAgo(15).getTime(), "chat-thread");

        yield* db.circleStreamEntry.createMany({
          data: [
            { id: messageEntryId, teamId: TEAM_ID, kind: "message", messageId: message.commentId },
            {
              id: threadedEntryId,
              teamId: TEAM_ID,
              kind: "message",
              messageId: threaded.commentId,
            },
          ],
        });
        yield* inTransaction((tx) => writer.deleteConversation({ tx, postId: post.postId }));

        const survivors = yield* db.teamMessageBoardPostComment.findMany({
          where: { id: { in: [message.commentId, threaded.commentId, legacy.commentId] } },
          orderBy: { createdAt: "asc" },
          select: {
            id: true,
            postId: true,
            teamId: true,
            repliesToId: true,
            replyToMessageId: true,
            filing: true,
          },
        });
        const rows = yield* surface(post.postId);

        expect(survivors).toEqual([
          {
            id: message.commentId,
            postId: null,
            teamId: TEAM_ID,
            repliesToId: null,
            replyToMessageId: null,
            filing: "corrected",
          },
          {
            id: threaded.commentId,
            postId: null,
            teamId: TEAM_ID,
            repliesToId: null,
            replyToMessageId: message.commentId,
            filing: "corrected",
          },
        ]);
        expect(rows.card).toBeNull();
        expect(rows.members).toEqual([]);
        expect(Array.map(rows.entries, ({ id }) => id)).toEqual([messageEntryId, threadedEntryId]);
      }).pipe(Effect.provide(testLayer)),
  );
});
