import { describe, expect, it } from "@effect/vitest";
import { PrismaService } from "@reintersect/database";
import { textDocument } from "@reintersect/tiptap/isomorphic";
import { Effect } from "effect";
import {
  applyDelivery,
  applyToGuest,
  CONNECTION_ID,
  createSourcePost,
  GUEST_PEER_ID,
  GUEST_TEAM_ID,
  HOST_PEER_ID,
  minutesAgo,
  reintersectApplyLayer,
  SLACK_PEER_ID,
  seedConnectedCircles,
} from "#connect/reintersect/testFixtures";
import { ApplyOutcome } from "#connect/types";

const SLACK_ACTOR_ID = "mirror-slack-actor";

const SLACK_TS = "1790596800.000100";

const hostCopyOfSlackPost = Effect.gen(function* () {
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
  const slackObject = yield* db.connectObject.create({
    data: {
      connectionId: CONNECTION_ID,
      originPeerId: SLACK_PEER_ID,
      originRowId: SLACK_TS,
      kind: "post",
    },
    select: { id: true },
  });

  yield* db.connectReplica.create({
    data: { objectId: slackObject.id, peerId: HOST_PEER_ID, postId },
  });

  const backfill = yield* db.connectDelivery.create({
    data: {
      connectionId: CONNECTION_ID,
      sourcePeerId: HOST_PEER_ID,
      targetPeerId: GUEST_PEER_ID,
      objectKind: "post",
      op: "backfill",
      sourceRowId: postId,
      sourceRootId: postId,
    },
  });

  return { hostPostId: postId, slackObjectId: slackObject.id, backfill };
});

describe("applyPostInsert", () => {
  it.effect("backfills the host's copy of a Slack conversation onto the Slack object", () =>
    Effect.gen(function* () {
      const db = yield* PrismaService;

      const { hostPostId, slackObjectId, backfill } = yield* hostCopyOfSlackPost;
      const outcome = yield* applyDelivery(backfill);
      const guestReplica = yield* db.connectReplica.findUniqueOrThrow({
        where: { objectId_peerId: { objectId: slackObjectId, peerId: GUEST_PEER_ID } },
        select: { postId: true, state: true },
      });
      const guestPost = yield* db.teamMessageBoardPost.findUniqueOrThrow({
        where: { id: guestReplica.postId ?? "" },
        select: { teamId: true, authorId: true, content: true },
      });
      const hostObjects = yield* db.connectObject.count({
        where: { originPeerId: HOST_PEER_ID, originRowId: hostPostId },
      });

      expect(outcome).toEqual(ApplyOutcome.delivered());
      expect(guestReplica.state).toBe("live");
      expect(guestPost).toEqual({
        teamId: GUEST_TEAM_ID,
        authorId: SLACK_ACTOR_ID,
        content: textDocument("Posted in Slack"),
      });
      expect(hostObjects, "the relay never mints a second object for the Slack message").toBe(0);
    }).pipe(Effect.provide(reintersectApplyLayer)),
  );

  it.effect("never relays the Slack copy live", () =>
    Effect.gen(function* () {
      const { hostPostId } = yield* hostCopyOfSlackPost;

      expect(yield* applyToGuest(hostPostId, "insert")).toEqual(
        ApplyOutcome.skipped({ reason: "mirror_echo" }),
      );
    }).pipe(Effect.provide(reintersectApplyLayer)),
  );

  it.effect("skips a backfilled copy whose origin retracted it", () =>
    Effect.gen(function* () {
      const db = yield* PrismaService;

      const { slackObjectId, backfill } = yield* hostCopyOfSlackPost;

      yield* db.connectObject.update({
        where: { id: slackObjectId },
        data: { retractedAt: minutesAgo(1) },
      });

      expect(yield* applyDelivery(backfill)).toEqual(ApplyOutcome.skipped({ reason: "retracted" }));
    }).pipe(Effect.provide(reintersectApplyLayer)),
  );
});
