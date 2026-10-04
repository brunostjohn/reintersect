import { describe, expect, it } from "@effect/vitest";
import { PrismaService } from "@reintersect/database";
import { textDocument } from "@reintersect/tiptap/isomorphic";
import { Effect } from "effect";
import {
  appendSourceReply,
  applyToGuest,
  CONNECTION_ID,
  createSourcePost,
  GUEST_PEER_ID,
  HOST_PEER_ID,
  minutesAgo,
  reintersectApplyLayer,
  SLACK_PEER_ID,
  seedConnectedCircles,
} from "#connect/reintersect/testFixtures";
import { ApplyOutcome } from "#connect/types";

const SLACK_ACTOR_ID = "relay-slack-actor";

const SLACK_ROOT_TS = "1790596800.000100";

const SLACK_REPLY_TS = "1790596860.000100";

const hostCopyOfSlackThread = Effect.gen(function* () {
  const db = yield* PrismaService;

  yield* seedConnectedCircles;
  yield* db.actor.create({
    data: {
      id: SLACK_ACTOR_ID,
      kind: "external",
      sourcePeerId: SLACK_PEER_ID,
      externalUserId: "U123",
      displayName: "Aaron Boodman",
      externalWorkspaceName: "Rocicorp",
    },
  });

  const { postId } = yield* createSourcePost({
    text: "Posted in Slack",
    createdAt: minutesAgo(30),
    authorActorId: SLACK_ACTOR_ID,
  });
  const { commentId } = yield* appendSourceReply({
    postId,
    text: "Replied in Slack",
    createdAt: minutesAgo(29),
    authorActorId: SLACK_ACTOR_ID,
  });
  const slackRoot = yield* db.connectObject.create({
    data: {
      connectionId: CONNECTION_ID,
      originPeerId: SLACK_PEER_ID,
      originRowId: SLACK_ROOT_TS,
      kind: "post",
      replicas: { create: { peerId: HOST_PEER_ID, postId } },
    },
    select: { id: true },
  });
  const slackReply = yield* db.connectObject.create({
    data: {
      connectionId: CONNECTION_ID,
      originPeerId: SLACK_PEER_ID,
      originRowId: SLACK_REPLY_TS,
      kind: "reply",
      rootObjectId: slackRoot.id,
      parentObjectId: slackRoot.id,
      replicas: { create: { peerId: HOST_PEER_ID, commentId } },
    },
    select: { id: true },
  });
  const backfill = {
    connectionId: CONNECTION_ID,
    sourcePeerId: HOST_PEER_ID,
    targetPeerId: GUEST_PEER_ID,
    op: "backfill",
    sourceRootId: postId,
  } as const;

  yield* db.connectDelivery.createMany({
    data: [
      { ...backfill, objectKind: "post", sourceRowId: postId },
      { ...backfill, objectKind: "reply", sourceRowId: commentId },
    ],
  });

  return {
    hostPostId: postId,
    hostReplyId: commentId,
    slackRootId: slackRoot.id,
    slackReplyId: slackReply.id,
  };
});

const guestReplicaOf = (objectId: string) =>
  Effect.flatMap(PrismaService, (db) =>
    db.connectReplica.findUniqueOrThrow({
      where: { objectId_peerId: { objectId, peerId: GUEST_PEER_ID } },
      select: { postId: true, commentId: true, state: true },
    }),
  );

describe("applyReplyInsert", () => {
  it.effect("backfills the host's copy of a Slack reply onto the Slack object", () =>
    Effect.gen(function* () {
      const db = yield* PrismaService;

      const thread = yield* hostCopyOfSlackThread;

      yield* applyToGuest(thread.hostPostId, "backfill");

      const outcome = yield* applyToGuest(thread.hostReplyId, "backfill");
      const guestRoot = yield* guestReplicaOf(thread.slackRootId);
      const guestReplica = yield* guestReplicaOf(thread.slackReplyId);
      const guestReply = yield* db.teamMessageBoardPostComment.findUniqueOrThrow({
        where: { id: guestReplica.commentId ?? "" },
        select: { postId: true, authorId: true, content: true },
      });
      const hostObjects = yield* db.connectObject.count({
        where: { originPeerId: HOST_PEER_ID, originRowId: thread.hostReplyId },
      });

      expect(outcome).toEqual(ApplyOutcome.delivered());
      expect(guestReplica.state).toBe("live");
      expect(guestReply).toEqual({
        postId: guestRoot.postId,
        authorId: SLACK_ACTOR_ID,
        content: textDocument("Replied in Slack"),
      });
      expect(hostObjects, "the relay never mints a second object for the Slack reply").toBe(0);
    }).pipe(Effect.provide(reintersectApplyLayer)),
  );

  it.effect("never relays the Slack reply live", () =>
    Effect.gen(function* () {
      const db = yield* PrismaService;

      const thread = yield* hostCopyOfSlackThread;

      yield* applyToGuest(thread.hostPostId, "backfill");
      yield* applyToGuest(thread.hostReplyId, "backfill");

      const outcome = yield* applyToGuest(thread.hostReplyId, "insert");
      const guestReplies = yield* db.connectReplica.count({
        where: { peerId: GUEST_PEER_ID, commentId: { not: null } },
      });

      expect(outcome).toEqual(ApplyOutcome.skipped({ reason: "mirror_echo" }));
      expect(guestReplies).toBe(1);
    }).pipe(Effect.provide(reintersectApplyLayer)),
  );

  it.effect("skips a backfilled reply whose origin retracted it", () =>
    Effect.gen(function* () {
      const db = yield* PrismaService;

      const thread = yield* hostCopyOfSlackThread;

      yield* applyToGuest(thread.hostPostId, "backfill");
      yield* db.connectObject.update({
        where: { id: thread.slackReplyId },
        data: { retractedAt: minutesAgo(1) },
      });

      expect(yield* applyToGuest(thread.hostReplyId, "backfill")).toEqual(
        ApplyOutcome.skipped({ reason: "retracted" }),
      );
    }).pipe(Effect.provide(reintersectApplyLayer)),
  );
});
