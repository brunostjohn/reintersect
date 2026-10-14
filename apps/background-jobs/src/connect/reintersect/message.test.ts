import { describe, expect, it } from "@effect/vitest";
import { PrismaService } from "@reintersect/database";
import { SANDBOX_ORG_ID } from "@reintersect/database/seedIds";
import { createUlid } from "@reintersect/database/ulid";
import { CIRCLE_AGENT_ACTOR_ID } from "@reintersect/effect/schema";
import { markConnectCaptureOff } from "@reintersect/effect/utils";
import { textDocument } from "@reintersect/tiptap/isomorphic";
import { BRUNO_MEMBER_ID, REINTERSECT_ORG_ID } from "@reintersect/zero/test";
import { Array, Effect } from "effect";
import { ensureAgentActor } from "#circleAgent/actor";
import { CircleTimelineWriter } from "#circleTimeline/writer";
import {
  appendSourceReply,
  applyDelivery,
  applyToGuest,
  createSourcePost,
  deliveryFor,
  GUEST_PEER_ID,
  GUEST_TEAM_ID,
  guestMirrorOf,
  HOST_PEER_ID,
  HOST_TEAM_ID,
  inTransaction,
  minutesAgo,
  reintersectChatApplyLayer,
  scheduledJobs,
  seedConnectedCircles,
  sendSourceMessage,
} from "#connect/reintersect/testFixtures";
import { ApplyOutcome } from "#connect/types";

const guestCopyOf = (messageId: string) =>
  Effect.gen(function* () {
    const db = yield* PrismaService;

    const { replica } = yield* guestMirrorOf(messageId);

    return yield* db.teamMessageBoardPostComment.findUniqueOrThrow({
      where: { id: replica.commentId ?? "" },
      select: {
        id: true,
        teamId: true,
        postId: true,
        filing: true,
        content: true,
        editedAt: true,
        replyToMessageId: true,
        author: { select: { kind: true, sourcePeerId: true, externalUserId: true } },
        streamEntry: { select: { kind: true } },
        reactions: { select: { emoji: true } },
      },
    });
  });

const guestStream = Effect.flatMap(PrismaService, (db) =>
  db.circleStreamEntry.findMany({
    where: { teamId: GUEST_TEAM_ID, kind: "message" },
    orderBy: { id: "asc" },
    select: { message: { select: { content: true } } },
  }),
);

const skippedWith = (reason: string) => ApplyOutcome.skipped({ reason });

describe("mirroring a chat message to another workspace", () => {
  it.effect("lands as an unfiled chat message by the person's stand-in", () =>
    Effect.gen(function* () {
      yield* seedConnectedCircles;

      const sent = yield* sendSourceMessage({ text: "Ship Thursday?", createdAt: minutesAgo(5) });
      const outcome = yield* applyToGuest(sent.commentId, "insert");
      const copy = yield* guestCopyOf(sent.commentId);
      const jobs = yield* scheduledJobs;

      expect(outcome).toEqual(ApplyOutcome.delivered());
      expect(copy).toMatchObject({
        teamId: GUEST_TEAM_ID,
        postId: null,
        filing: "pending",
        content: textDocument("Ship Thursday?"),
        replyToMessageId: null,
        author: { kind: "external", sourcePeerId: HOST_PEER_ID, externalUserId: BRUNO_MEMBER_ID },
        streamEntry: { kind: "message" },
      });
      expect(Array.map(jobs, ({ jobId }) => jobId)).toEqual(
        expect.arrayContaining(["sync-comment-to-meilisearch", "create-comment-notifications"]),
      );
    }).pipe(Effect.provide(reintersectChatApplyLayer())),
  );

  it.effect("applies a replayed insert once", () =>
    Effect.gen(function* () {
      yield* seedConnectedCircles;

      const sent = yield* sendSourceMessage({ text: "Once only", createdAt: minutesAgo(5) });
      const delivery = yield* deliveryFor({
        sourceRowId: sent.commentId,
        op: "insert",
        targetPeerId: GUEST_PEER_ID,
      });

      expect(yield* applyDelivery(delivery)).toEqual(ApplyOutcome.delivered());
      expect(yield* applyDelivery(delivery)).toEqual(skippedWith("already_applied"));
      expect(yield* guestStream).toHaveLength(1);
    }).pipe(Effect.provide(reintersectChatApplyLayer())),
  );

  it.effect("keeps a burst in the order it was sent", () =>
    Effect.gen(function* () {
      yield* seedConnectedCircles;

      const sent = yield* Effect.forEach(["one", "two", "three"], (text, index) =>
        sendSourceMessage({ text, createdAt: minutesAgo(10 - index) }),
      );

      yield* Effect.forEach(sent, ({ commentId }) => applyToGuest(commentId, "insert"), {
        discard: true,
      });

      expect(Array.map(yield* guestStream, ({ message }) => message?.content)).toEqual([
        textDocument("one"),
        textDocument("two"),
        textDocument("three"),
      ]);
    }).pipe(Effect.provide(reintersectChatApplyLayer())),
  );

  it.effect("follows an edit and a delete through the mapping", () =>
    Effect.gen(function* () {
      const db = yield* PrismaService;

      yield* seedConnectedCircles;

      const sent = yield* sendSourceMessage({ text: "Ship Thrusday", createdAt: minutesAgo(5) });

      yield* applyToGuest(sent.commentId, "insert");
      yield* db.connectDelivery.updateMany({
        where: { sourceRowId: sent.commentId, targetPeerId: GUEST_PEER_ID },
        data: { state: "delivered" },
      });

      const { replica } = yield* guestMirrorOf(sent.commentId);

      yield* db.teamMessageBoardPostComment.update({
        where: { id: sent.commentId },
        data: { content: textDocument("Ship Thursday"), editedAt: minutesAgo(1) },
      });

      expect(yield* applyToGuest(sent.commentId, "update")).toEqual(ApplyOutcome.delivered());
      expect((yield* guestCopyOf(sent.commentId)).content).toEqual(textDocument("Ship Thursday"));

      yield* db.teamMessageBoardPostComment.delete({ where: { id: sent.commentId } });

      expect(yield* applyToGuest(sent.commentId, "delete")).toEqual(ApplyOutcome.delivered());
      expect(
        yield* db.teamMessageBoardPostComment.findUnique({
          where: { id: replica.commentId ?? "" },
        }),
      ).toBeNull();
    }).pipe(Effect.provide(reintersectChatApplyLayer())),
  );

  it.effect("carries a reaction onto the copy", () =>
    Effect.gen(function* () {
      const db = yield* PrismaService;

      yield* seedConnectedCircles;

      const sent = yield* sendSourceMessage({ text: "Ship it", createdAt: minutesAgo(5) });

      yield* applyToGuest(sent.commentId, "insert");

      const member = yield* db.teamMember.create({
        data: { teamId: HOST_TEAM_ID, memberId: BRUNO_MEMBER_ID, role: "owner" },
        select: { id: true },
      });
      const reaction = yield* db.teamMessageBoardPostCommentReaction.create({
        data: { commentId: sent.commentId, createdByTeamMemberId: member.id, emoji: "🎉" },
        select: { id: true },
      });

      expect(yield* applyToGuest(reaction.id, "insert")).toEqual(ApplyOutcome.delivered());
      expect((yield* guestCopyOf(sent.commentId)).reactions).toEqual([{ emoji: "🎉" }]);
    }).pipe(Effect.provide(reintersectChatApplyLayer())),
  );

  it.effect("points an inline reply at the copy of the message it answers", () =>
    Effect.gen(function* () {
      yield* seedConnectedCircles;

      const asked = yield* sendSourceMessage({ text: "Thursday?", createdAt: minutesAgo(6) });
      const answered = yield* sendSourceMessage({
        text: "Yes",
        createdAt: minutesAgo(5),
        replyToMessageId: asked.commentId,
      });

      yield* applyToGuest(asked.commentId, "insert");
      yield* applyToGuest(answered.commentId, "insert");

      const askedCopy = yield* guestCopyOf(asked.commentId);

      expect((yield* guestCopyOf(answered.commentId)).replyToMessageId).toBe(askedCopy.id);
    }).pipe(Effect.provide(reintersectChatApplyLayer())),
  );

  it.effect("drops the reply link when the answered message never crossed", () =>
    Effect.gen(function* () {
      yield* seedConnectedCircles;
      yield* ensureAgentActor;

      const agent = yield* sendSourceMessage({
        text: "Here is a summary",
        createdAt: minutesAgo(6),
        authorActorId: CIRCLE_AGENT_ACTOR_ID,
      });
      const answered = yield* sendSourceMessage({
        text: "Thanks",
        createdAt: minutesAgo(5),
        replyToMessageId: agent.commentId,
      });

      expect(yield* applyToGuest(agent.commentId, "insert")).toEqual(skippedWith("local_author"));
      expect(yield* applyToGuest(answered.commentId, "insert")).toEqual(ApplyOutcome.delivered());
      expect((yield* guestCopyOf(answered.commentId)).replyToMessageId).toBeNull();
    }).pipe(Effect.provide(reintersectChatApplyLayer())),
  );

  it.effect("keeps an internal message home", () =>
    Effect.gen(function* () {
      const db = yield* PrismaService;

      yield* seedConnectedCircles;

      const sent = yield* sendSourceMessage({ text: "Between us", createdAt: minutesAgo(5) });

      yield* db.teamMessageBoardPostComment.update({
        where: { id: sent.commentId },
        data: { internal: true },
      });

      expect(yield* applyToGuest(sent.commentId, "insert")).toEqual(skippedWith("internal"));
      expect(yield* guestStream).toEqual([]);
    }).pipe(Effect.provide(reintersectChatApplyLayer())),
  );

  it.effect("files a pane reply into the copy of its conversation", () =>
    Effect.gen(function* () {
      yield* seedConnectedCircles;

      const { postId } = yield* createSourcePost({
        text: "Launch plan",
        createdAt: minutesAgo(30),
      });

      yield* applyToGuest(postId, "insert");

      const { replica } = yield* guestMirrorOf(postId);
      const sent = yield* sendSourceMessage({
        text: "I'll write the email",
        createdAt: minutesAgo(5),
        postId,
      });

      expect(yield* applyToGuest(sent.commentId, "insert")).toEqual(ApplyOutcome.delivered());
      expect(yield* guestCopyOf(sent.commentId)).toMatchObject({
        postId: replica.postId,
        filing: "explicit",
      });
    }).pipe(Effect.provide(reintersectChatApplyLayer())),
  );

  it.effect("skips the filed message's reply row so it crosses once", () =>
    Effect.gen(function* () {
      const db = yield* PrismaService;

      yield* seedConnectedCircles;

      const { postId } = yield* createSourcePost({
        text: "Launch plan",
        createdAt: minutesAgo(30),
      });

      yield* applyToGuest(postId, "insert");

      const sent = yield* sendSourceMessage({
        text: "I'll write the email",
        createdAt: minutesAgo(5),
        postId,
      });

      const replyRow = yield* db.connectDelivery.findFirstOrThrow({
        where: { sourceRowId: sent.commentId, targetPeerId: GUEST_PEER_ID, objectKind: "reply" },
      });

      expect(yield* applyToGuest(sent.commentId, "insert")).toEqual(ApplyOutcome.delivered());
      expect(yield* applyDelivery(replyRow)).toEqual(skippedWith("chat_message"));
    }).pipe(Effect.provide(reintersectChatApplyLayer())),
  );

  it.effect("never names a message from before the connection", () =>
    Effect.gen(function* () {
      const db = yield* PrismaService;
      const writer = yield* CircleTimelineWriter;

      yield* seedConnectedCircles;

      const before = yield* inTransaction((tx) =>
        markConnectCaptureOff.pipe(
          Effect.andThen(
            writer.appendChatMessage({
              tx,
              teamId: HOST_TEAM_ID,
              authorActorId: BRUNO_MEMBER_ID,
              content: textDocument("Said before"),
              createdAt: minutesAgo(60),
              eventId: createUlid(minutesAgo(60).getTime()),
              postId: null,
              replyToMessageId: null,
            }),
          ),
        ),
      );

      yield* db.teamMessageBoardPostComment.update({
        where: { id: before.commentId },
        data: { content: textDocument("Said before, edited") },
      });

      expect(yield* applyToGuest(before.commentId, "update")).toEqual(skippedWith("not_mirrored"));
      expect(yield* guestStream).toEqual([]);
    }).pipe(Effect.provide(reintersectChatApplyLayer())),
  );
});

describe("the chat capability rule for a shared circle", () => {
  it.effect("keeps chat on the board when the receiving workspace has chat off", () =>
    Effect.gen(function* () {
      yield* seedConnectedCircles;

      const sent = yield* sendSourceMessage({ text: "Ship Thursday?", createdAt: minutesAgo(5) });

      expect(yield* applyToGuest(sent.commentId, "insert")).toEqual(skippedWith("chat_message"));
      expect(yield* guestStream).toEqual([]);
    }).pipe(
      Effect.provide(
        reintersectChatApplyLayer((organizationId) => organizationId !== SANDBOX_ORG_ID),
      ),
    ),
  );

  it.effect("keeps chat on the board for both when the sending workspace has chat off", () =>
    Effect.gen(function* () {
      yield* seedConnectedCircles;

      const sent = yield* sendSourceMessage({ text: "Ship Thursday?", createdAt: minutesAgo(5) });

      expect(yield* applyToGuest(sent.commentId, "insert")).toEqual(skippedWith("chat_message"));
    }).pipe(
      Effect.provide(
        reintersectChatApplyLayer((organizationId) => organizationId !== REINTERSECT_ORG_ID),
      ),
    ),
  );

  it.effect("applies a board reply as a reply while chat is off", () =>
    Effect.gen(function* () {
      yield* seedConnectedCircles;

      const { postId } = yield* createSourcePost({
        text: "Launch plan",
        createdAt: minutesAgo(30),
      });

      yield* applyToGuest(postId, "insert");

      const { commentId } = yield* appendSourceReply({
        postId,
        text: "Thursday works",
        createdAt: minutesAgo(5),
      });

      expect(yield* applyToGuest(commentId, "insert")).toEqual(ApplyOutcome.delivered());
      expect((yield* guestMirrorOf(commentId)).replica.commentId).not.toBeNull();
    }).pipe(Effect.provide(reintersectChatApplyLayer(() => false))),
  );
});
