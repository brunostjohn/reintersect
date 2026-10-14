import { describe, expect, it } from "@effect/vitest";
import { PrismaService } from "@reintersect/database";
import { SANDBOX_ORG_ID } from "@reintersect/database/seedIds";
import { createUlid } from "@reintersect/database/ulid";
import { textDocument } from "@reintersect/tiptap/isomorphic";
import { Array, Effect } from "effect";
import { CircleTimelineWriter } from "#circleTimeline/writer";
import { createOriginUpload } from "#connect/copies/testFixtures";
import {
  appendSourceReply,
  applyToGuest,
  createSourcePost,
  GUEST_MEMBER_ID,
  GUEST_PEER_ID,
  GUEST_TEAM_ID,
  guestMirrorOf,
  inTransaction,
  minutesAgo,
  NOW,
  reintersectApplyLayer,
  scheduledJobs,
  seedConnectedCircles,
} from "#connect/reintersect/testFixtures";
import { ApplyOutcome } from "#connect/types";

const TOMBSTONE = textDocument("Deleted by Reintersect");

const mirrorPost = (text: string) =>
  Effect.gen(function* () {
    const source = yield* createSourcePost({ text, createdAt: minutesAgo(30) });

    expect(yield* applyToGuest(source.postId, "insert")).toEqual(ApplyOutcome.delivered());

    const { replica } = yield* guestMirrorOf(source.postId);

    return { sourcePostId: source.postId, mirrorPostId: replica.postId ?? "" };
  });

interface MirrorReplyOptions {
  readonly postId: string;
  readonly text: string;
  readonly minutes: number;
  readonly repliesToId?: string;
}

const mirrorReply = ({ minutes, ...options }: MirrorReplyOptions) =>
  Effect.gen(function* () {
    const source = yield* appendSourceReply({ ...options, createdAt: minutesAgo(minutes) });

    expect(yield* applyToGuest(source.commentId, "insert")).toEqual(ApplyOutcome.delivered());

    const { replica } = yield* guestMirrorOf(source.commentId);

    return { sourceId: source.commentId, mirrorId: replica.commentId ?? "" };
  });

const guestCaptures = Effect.flatMap(PrismaService, (db) =>
  db.connectDelivery.count({ where: { sourcePeerId: GUEST_PEER_ID } }),
);

const retractionJobs = (jobId: string) =>
  Effect.map(
    scheduledJobs,
    Array.filter((job) => job.jobId === jobId),
  );

describe("applyDelete", () => {
  it.effect("tombstones a conversation that still carries the guest circle's replies", () =>
    Effect.gen(function* () {
      const db = yield* PrismaService;
      const writer = yield* CircleTimelineWriter;

      yield* seedConnectedCircles;

      const { sourcePostId, mirrorPostId } = yield* mirrorPost("Plan");
      const hostReply = yield* mirrorReply({ postId: sourcePostId, text: "Host", minutes: 20 });
      const guestReply = yield* appendSourceReply({
        postId: mirrorPostId,
        text: "Guest answer",
        createdAt: minutesAgo(10),
        authorActorId: GUEST_MEMBER_ID,
      });
      const guestNote = yield* appendSourceReply({
        postId: mirrorPostId,
        text: "Guest-only note",
        createdAt: minutesAgo(5),
        authorActorId: GUEST_MEMBER_ID,
        internal: true,
      });
      const mirrorAuthor = yield* db.teamMessageBoardPost.findUniqueOrThrow({
        where: { id: mirrorPostId },
        select: { authorId: true },
      });

      yield* inTransaction((tx) => writer.deleteConversation({ tx, postId: sourcePostId }));

      const capturesBefore = yield* guestCaptures;
      const outcome = yield* applyToGuest(sourcePostId, "delete");
      const tombstone = yield* db.teamMessageBoardPost.findUniqueOrThrow({
        where: { id: mirrorPostId },
        select: { title: true, content: true, authorId: true, author: { select: { kind: true } } },
      });
      const survivors = yield* db.teamMessageBoardPostComment.findMany({
        where: { postId: mirrorPostId },
        orderBy: { createdAt: "asc" },
        select: { id: true },
      });
      const { object, replica } = yield* guestMirrorOf(sourcePostId);

      expect(outcome).toEqual(ApplyOutcome.delivered());
      expect(tombstone).toEqual({
        title: TOMBSTONE,
        content: TOMBSTONE,
        authorId: mirrorAuthor.authorId,
        author: { kind: "external" },
      });
      expect(Array.map(survivors, ({ id }) => id)).toEqual([
        hostReply.mirrorId,
        guestReply.commentId,
        guestNote.commentId,
      ]);
      expect(replica).toMatchObject({ postId: mirrorPostId, state: "retracted" });
      expect(object.retractedAt).toEqual(new Date(NOW));
      expect(yield* guestCaptures, "the tombstone is never captured again").toBe(capturesBefore);
      expect(yield* retractionJobs("remove-notifications")).toHaveLength(1);
    }).pipe(Effect.provide(reintersectApplyLayer)),
  );

  it.effect("hard-deletes a conversation that only carries the origin's content", () =>
    Effect.gen(function* () {
      const db = yield* PrismaService;
      const writer = yield* CircleTimelineWriter;

      yield* seedConnectedCircles;

      const { sourcePostId, mirrorPostId } = yield* mirrorPost("Plan");

      yield* mirrorReply({ postId: sourcePostId, text: "Host", minutes: 20 });
      yield* inTransaction((tx) => writer.deleteConversation({ tx, postId: sourcePostId }));

      const outcome = yield* applyToGuest(sourcePostId, "delete");
      const { replica } = yield* guestMirrorOf(sourcePostId);

      expect(outcome).toEqual(ApplyOutcome.delivered());
      expect(yield* db.teamMessageBoardPost.findUnique({ where: { id: mirrorPostId } })).toBeNull();
      expect(yield* db.teamMessageBoardPostComment.count({ where: { postId: mirrorPostId } })).toBe(
        0,
      );
      expect(replica.state).toBe("retracted");
    }).pipe(Effect.provide(reintersectApplyLayer)),
  );

  it.effect("keeps a chat message and its files when the conversation it was filed in goes", () =>
    Effect.gen(function* () {
      const db = yield* PrismaService;
      const writer = yield* CircleTimelineWriter;

      yield* seedConnectedCircles;

      const { sourcePostId, mirrorPostId } = yield* mirrorPost("Plan");
      const filed = yield* mirrorReply({
        postId: sourcePostId,
        text: "In the thread",
        minutes: 20,
      });

      yield* db.circleStreamEntry.create({
        data: {
          id: createUlid(minutesAgo(20).getTime()),
          teamId: GUEST_TEAM_ID,
          kind: "message",
          messageId: filed.mirrorId,
        },
      });
      yield* createOriginUpload({
        id: "retract-chat-file",
        kind: "file",
        location: { uploadLocation: "Comment", locationId: filed.mirrorId },
        orgId: SANDBOX_ORG_ID,
        memberId: GUEST_MEMBER_ID,
      });
      yield* inTransaction((tx) => writer.deleteConversation({ tx, postId: sourcePostId }));

      const outcome = yield* applyToGuest(sourcePostId, "delete");
      const message = yield* db.teamMessageBoardPostComment.findUnique({
        where: { id: filed.mirrorId },
        select: { postId: true },
      });
      const upload = yield* db.fileUpload.findUniqueOrThrow({
        where: { id: "retract-chat-file" },
        select: { status: true },
      });

      expect(outcome).toEqual(ApplyOutcome.delivered());
      expect(yield* db.teamMessageBoardPost.findUnique({ where: { id: mirrorPostId } })).toBeNull();
      expect(message).toEqual({ postId: null });
      expect(upload).toEqual({ status: "Uploaded" });
    }).pipe(Effect.provide(reintersectApplyLayer)),
  );

  it.effect("tombstones a conversation that holds the guest circle's own call", () =>
    Effect.gen(function* () {
      const db = yield* PrismaService;
      const writer = yield* CircleTimelineWriter;

      yield* seedConnectedCircles;

      const { sourcePostId, mirrorPostId } = yield* mirrorPost("Plan");
      const call = yield* db.call.create({
        data: {
          organizationId: SANDBOX_ORG_ID,
          teamId: GUEST_TEAM_ID,
          postId: mirrorPostId,
          createdById: GUEST_MEMBER_ID,
          status: "ended",
          title: "Guest sync",
          shareToken: "guest-call-share",
          roomName: "call_guest-call",
        },
      });

      yield* inTransaction((tx) => writer.deleteConversation({ tx, postId: sourcePostId }));

      const outcome = yield* applyToGuest(sourcePostId, "delete");
      const copy = yield* db.teamMessageBoardPost.findUnique({
        where: { id: mirrorPostId },
        select: { title: true, content: true },
      });
      const { replica } = yield* guestMirrorOf(sourcePostId);

      expect(outcome).toEqual(ApplyOutcome.delivered());
      expect(copy).toEqual({ title: TOMBSTONE, content: TOMBSTONE });
      expect(
        yield* db.call.findUnique({ where: { id: call.id }, select: { postId: true } }),
      ).toEqual({ postId: mirrorPostId });
      expect(replica.state).toBe("retracted");
    }).pipe(Effect.provide(reintersectApplyLayer)),
  );

  it.effect("tombstones a reply the guest answered and deletes one nobody answered", () =>
    Effect.gen(function* () {
      const db = yield* PrismaService;
      const writer = yield* CircleTimelineWriter;

      yield* seedConnectedCircles;

      const { sourcePostId, mirrorPostId } = yield* mirrorPost("Plan");
      const answered = yield* mirrorReply({ postId: sourcePostId, text: "Answered", minutes: 25 });
      const guestAnswer = yield* appendSourceReply({
        postId: mirrorPostId,
        text: "Guest answer",
        createdAt: minutesAgo(20),
        authorActorId: GUEST_MEMBER_ID,
        repliesToId: answered.mirrorId,
      });
      const lonely = yield* mirrorReply({ postId: sourcePostId, text: "Lonely", minutes: 15 });
      const hostFollowUp = yield* mirrorReply({
        postId: sourcePostId,
        text: "Host follow-up",
        minutes: 10,
        repliesToId: lonely.sourceId,
      });

      yield* inTransaction((tx) => writer.deleteReply({ tx, commentId: answered.sourceId }));
      yield* inTransaction((tx) => writer.deleteReply({ tx, commentId: lonely.sourceId }));

      const tombstoned = yield* applyToGuest(answered.sourceId, "delete");
      const removed = yield* applyToGuest(lonely.sourceId, "delete");
      const comments = yield* db.teamMessageBoardPostComment.findMany({
        where: { postId: mirrorPostId },
        orderBy: { createdAt: "asc" },
        select: { id: true, content: true, repliesToId: true },
      });
      const cleanups = yield* retractionJobs("remove-comment-subtree-artifacts");

      expect(tombstoned).toEqual(ApplyOutcome.delivered());
      expect(removed).toEqual(ApplyOutcome.delivered());
      expect(comments).toEqual([
        { id: answered.mirrorId, content: TOMBSTONE, repliesToId: null },
        {
          id: guestAnswer.commentId,
          content: textDocument("Guest answer"),
          repliesToId: answered.mirrorId,
        },
      ]);
      expect((yield* guestMirrorOf(answered.sourceId)).replica.state).toBe("retracted");
      expect(Array.map(cleanups, ({ payload }) => payload)).toEqual([
        { commentIds: [answered.mirrorId] },
        { commentIds: [lonely.mirrorId, hostFollowUp.mirrorId] },
      ]);
    }).pipe(Effect.provide(reintersectApplyLayer)),
  );
});
