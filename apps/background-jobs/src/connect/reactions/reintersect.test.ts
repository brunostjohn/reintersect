import type { ConnectOp } from "@reintersect/database/generatedClient";
import { describe, expect, it } from "@effect/vitest";
import { PrismaService } from "@reintersect/database";
import { BRUNO_MEMBER_ID, REINTERSECT_ORG_ID } from "@reintersect/zero/test";
import { Effect } from "effect";
import { reactionCopyId } from "#connect/reactions/copies";
import {
  appendSourceReply,
  applyDelivery,
  applyToGuest,
  CONNECTION_ID,
  createSourcePost,
  deliveryFor,
  GUEST_MEMBER_ID,
  GUEST_PEER_ID,
  GUEST_TEAM_ID,
  guestMirrorOf,
  HOST_PEER_ID,
  HOST_TEAM_ID,
  minutesAgo,
  reintersectApplyLayer,
  SLACK_PEER_ID,
  seedConnectedCircles,
} from "#connect/reintersect/testFixtures";
import { ApplyOutcome } from "#connect/types";

const ANCHOR = { exact: "Thursday", prefix: "on ", suffix: ".", start: 12 };

const THIRD_PEER_ID = "mirror-third-peer";

const THIRD_TEAM_ID = "mirror-third-team";

const guestCopyId = (reactionId: string) =>
  reactionCopyId({ originKey: reactionId, targetPeerId: GUEST_PEER_ID });

interface ApplyToOptions {
  readonly targetPeerId: string;
  readonly sourceRowId: string;
  readonly op: ConnectOp;
}

const applyTo = ({ targetPeerId, sourceRowId, op }: ApplyToOptions) =>
  Effect.flatMap(deliveryFor({ sourceRowId, op, targetPeerId }), applyDelivery);

const mirroredConversation = Effect.gen(function* () {
  const db = yield* PrismaService;

  yield* seedConnectedCircles;
  yield* db.team.create({
    data: {
      id: THIRD_TEAM_ID,
      name: "Launch",
      emoji: "🚀",
      slug: THIRD_TEAM_ID,
      orgId: REINTERSECT_ORG_ID,
      head: { create: { createdAt: new Date() } },
    },
  });
  yield* db.teamConnectionPeer.create({
    data: {
      id: THIRD_PEER_ID,
      connectionId: CONNECTION_ID,
      kind: "reintersect",
      role: "peer",
      status: "active",
      teamId: THIRD_TEAM_ID,
      organizationId: REINTERSECT_ORG_ID,
      displayName: "Third",
    },
  });

  const teamMember = yield* db.teamMember.create({
    data: { teamId: HOST_TEAM_ID, memberId: BRUNO_MEMBER_ID, role: "owner" },
  });
  const guestTeamMember = yield* db.teamMember.findFirstOrThrow({
    where: { teamId: GUEST_TEAM_ID, memberId: GUEST_MEMBER_ID },
    select: { id: true },
  });
  const { postId } = yield* createSourcePost({
    text: "Shipping on Thursday.",
    createdAt: minutesAgo(30),
  });
  const { commentId } = yield* appendSourceReply({
    postId,
    text: "Agreed",
    createdAt: minutesAgo(20),
  });

  yield* applyToGuest(postId, "insert");
  yield* applyToGuest(commentId, "insert");

  const guestPost = yield* guestMirrorOf(postId);
  const guestReply = yield* guestMirrorOf(commentId);

  return {
    teamMemberId: teamMember.id,
    guestTeamMemberId: guestTeamMember.id,
    postId,
    commentId,
    guestPostId: guestPost.replica.postId ?? "",
    guestCommentId: guestReply.replica.commentId ?? "",
  };
});

describe("applyReactionToReintersect", () => {
  it.effect("mirrors a member's reaction onto the copy as their external actor", () =>
    Effect.gen(function* () {
      const db = yield* PrismaService;

      const conversation = yield* mirroredConversation;
      const reaction = yield* db.teamMessageBoardPostReaction.create({
        data: {
          postId: conversation.postId,
          createdByTeamMemberId: conversation.teamMemberId,
          emoji: "👍",
          createdAt: minutesAgo(5),
        },
      });

      const outcome = yield* applyToGuest(reaction.id, "insert");
      const copy = yield* db.teamMessageBoardPostReaction.findUniqueOrThrow({
        where: { id: guestCopyId(reaction.id) },
        select: {
          postId: true,
          emoji: true,
          createdAt: true,
          createdByTeamMemberId: true,
          actor: { select: { kind: true, sourcePeerId: true, externalUserId: true } },
        },
      });
      const echoes = yield* db.connectDelivery.count({
        where: { sourceRowId: guestCopyId(reaction.id) },
      });

      expect(outcome).toEqual(ApplyOutcome.delivered());
      expect(copy).toEqual({
        postId: conversation.guestPostId,
        emoji: "👍",
        createdAt: minutesAgo(5),
        createdByTeamMemberId: null,
        actor: { kind: "external", sourcePeerId: HOST_PEER_ID, externalUserId: BRUNO_MEMBER_ID },
      });
      expect(echoes, "a mirrored reaction never captures again").toBe(0);
    }).pipe(Effect.provide(reintersectApplyLayer)),
  );

  it.effect("keeps a reply reaction's text anchor and applies it once", () =>
    Effect.gen(function* () {
      const db = yield* PrismaService;

      const conversation = yield* mirroredConversation;
      const reaction = yield* db.teamMessageBoardPostCommentReaction.create({
        data: {
          commentId: conversation.commentId,
          createdByTeamMemberId: conversation.teamMemberId,
          emoji: "🎉",
          anchor: ANCHOR,
        },
      });

      const first = yield* applyToGuest(reaction.id, "insert");
      const again = yield* applyToGuest(reaction.id, "insert");
      const copies = yield* db.teamMessageBoardPostCommentReaction.findMany({
        where: { commentId: conversation.guestCommentId },
        select: { id: true, emoji: true, anchor: true },
      });

      expect(first).toEqual(ApplyOutcome.delivered());
      expect(again).toEqual(ApplyOutcome.skipped({ reason: "already_applied" }));
      expect(copies).toEqual([{ id: guestCopyId(reaction.id), emoji: "🎉", anchor: ANCHOR }]);
    }).pipe(Effect.provide(reintersectApplyLayer)),
  );

  it.effect("removes the copy when the origin reaction is removed", () =>
    Effect.gen(function* () {
      const db = yield* PrismaService;

      const conversation = yield* mirroredConversation;
      const reaction = yield* db.teamMessageBoardPostReaction.create({
        data: {
          postId: conversation.postId,
          createdByTeamMemberId: conversation.teamMemberId,
          emoji: "👍",
        },
      });

      yield* applyToGuest(reaction.id, "insert");
      yield* db.teamMessageBoardPostReaction.delete({ where: { id: reaction.id } });

      const outcome = yield* applyToGuest(reaction.id, "delete");
      const remaining = yield* db.teamMessageBoardPostReaction.count({
        where: { postId: conversation.guestPostId },
      });

      expect(outcome).toEqual(ApplyOutcome.delivered());
      expect(remaining).toBe(0);
    }).pipe(Effect.provide(reintersectApplyLayer)),
  );

  it.effect("skips agent reactions, custom emoji and conversations that never crossed", () =>
    Effect.gen(function* () {
      const db = yield* PrismaService;

      const conversation = yield* mirroredConversation;
      const agent = yield* db.actor.create({
        data: { kind: "agent", displayName: "Reintersect" },
      });
      const local = yield* createSourcePost({ text: "Before the link", createdAt: minutesAgo(9) });

      yield* db.connectDelivery.deleteMany({
        where: { sourceRowId: local.postId, targetPeerId: GUEST_PEER_ID },
      });

      const byAgent = yield* db.teamMessageBoardPostReaction.create({
        data: { postId: conversation.postId, actorId: agent.id, emoji: "👀" },
      });
      const custom = yield* db.teamMessageBoardPostReaction.create({
        data: {
          postId: conversation.postId,
          createdByTeamMemberId: conversation.teamMemberId,
          emoji: "custom:emoji-party",
        },
      });
      const unshared = yield* db.teamMessageBoardPostReaction.create({
        data: {
          postId: local.postId,
          createdByTeamMemberId: conversation.teamMemberId,
          emoji: "👍",
        },
      });

      expect(yield* applyToGuest(byAgent.id, "insert")).toEqual(
        ApplyOutcome.skipped({ reason: "local_author" }),
      );
      expect(yield* applyToGuest(custom.id, "insert")).toEqual(
        ApplyOutcome.skipped({ reason: "custom_emoji" }),
      );
      expect(yield* applyToGuest(unshared.id, "insert")).toEqual(
        ApplyOutcome.skipped({ reason: "parent_not_shared" }),
      );
    }).pipe(Effect.provide(reintersectApplyLayer)),
  );

  it.effect("relays a Slack person's reaction in a backfill and keeps their actor", () =>
    Effect.gen(function* () {
      const db = yield* PrismaService;

      const conversation = yield* mirroredConversation;
      const slackActor = yield* db.actor.create({
        data: {
          kind: "external",
          sourcePeerId: SLACK_PEER_ID,
          externalUserId: "U123",
          displayName: "Aaron Boodman",
        },
      });
      const reaction = yield* db.teamMessageBoardPostReaction.create({
        data: { postId: conversation.postId, actorId: slackActor.id, emoji: "🚀" },
      });
      const backfill = yield* db.connectDelivery.create({
        data: {
          connectionId: CONNECTION_ID,
          sourcePeerId: HOST_PEER_ID,
          targetPeerId: GUEST_PEER_ID,
          objectKind: "reaction",
          op: "backfill",
          sourceRowId: reaction.id,
          sourceRootId: conversation.postId,
        },
      });

      const live = yield* applyToGuest(reaction.id, "insert");
      const relayed = yield* applyDelivery(backfill);
      const copy = yield* db.teamMessageBoardPostReaction.findUniqueOrThrow({
        where: { id: guestCopyId(reaction.id) },
        select: { postId: true, actorId: true },
      });

      expect(live).toEqual(ApplyOutcome.skipped({ reason: "mirror_echo" }));
      expect(relayed).toEqual(ApplyOutcome.delivered());
      expect(copy).toEqual({ postId: conversation.guestPostId, actorId: slackActor.id });
    }).pipe(Effect.provide(reintersectApplyLayer)),
  );

  it.effect("keeps a copy a circle admin removed local to their own side", () =>
    Effect.gen(function* () {
      const db = yield* PrismaService;

      const conversation = yield* mirroredConversation;

      yield* applyTo({
        targetPeerId: THIRD_PEER_ID,
        sourceRowId: conversation.postId,
        op: "insert",
      });

      const reaction = yield* db.teamMessageBoardPostReaction.create({
        data: {
          postId: conversation.postId,
          createdByTeamMemberId: conversation.teamMemberId,
          emoji: "👍",
        },
      });
      const thirdCopyId = reactionCopyId({ originKey: reaction.id, targetPeerId: THIRD_PEER_ID });

      yield* applyToGuest(reaction.id, "insert");
      yield* applyTo({ targetPeerId: THIRD_PEER_ID, sourceRowId: reaction.id, op: "insert" });
      yield* db.teamMessageBoardPostReaction.delete({ where: { id: guestCopyId(reaction.id) } });

      const removal = { sourceRowId: guestCopyId(reaction.id), op: "delete" } as const;
      const onOrigin = yield* applyTo({ ...removal, targetPeerId: HOST_PEER_ID });
      const onThird = yield* applyTo({ ...removal, targetPeerId: THIRD_PEER_ID });
      const origin = yield* db.teamMessageBoardPostReaction.count({ where: { id: reaction.id } });
      const thirdCopy = yield* db.teamMessageBoardPostReaction.count({
        where: { id: thirdCopyId },
      });

      expect(onOrigin).toEqual(ApplyOutcome.skipped({ reason: "not_mirrored" }));
      expect(onThird).toEqual(ApplyOutcome.skipped({ reason: "not_mirrored" }));
      expect(origin, "the origin reaction stays").toBe(1);
      expect(thirdCopy, "the third workspace's copy stays").toBe(1);
    }).pipe(Effect.provide(reintersectApplyLayer)),
  );

  it.effect("never lets the host's local removal reach a copy it relayed", () =>
    Effect.gen(function* () {
      const db = yield* PrismaService;

      const conversation = yield* mirroredConversation;

      yield* applyTo({
        targetPeerId: THIRD_PEER_ID,
        sourceRowId: conversation.postId,
        op: "insert",
      });

      const fromGuest = yield* db.teamMessageBoardPostReaction.create({
        data: {
          postId: conversation.guestPostId,
          createdByTeamMemberId: conversation.guestTeamMemberId,
          emoji: "🎉",
        },
      });

      yield* applyTo({ targetPeerId: HOST_PEER_ID, sourceRowId: fromGuest.id, op: "insert" });

      const hostCopyId = reactionCopyId({ originKey: fromGuest.id, targetPeerId: HOST_PEER_ID });
      const relayedId = reactionCopyId({ originKey: hostCopyId, targetPeerId: THIRD_PEER_ID });
      const relay = yield* db.connectDelivery.create({
        data: {
          connectionId: CONNECTION_ID,
          sourcePeerId: HOST_PEER_ID,
          targetPeerId: THIRD_PEER_ID,
          objectKind: "reaction",
          op: "backfill",
          sourceRowId: hostCopyId,
          sourceRootId: conversation.postId,
        },
      });

      expect(yield* applyDelivery(relay)).toEqual(ApplyOutcome.delivered());

      yield* db.teamMessageBoardPostReaction.delete({ where: { id: hostCopyId } });

      const localRemoval = yield* applyTo({
        targetPeerId: THIRD_PEER_ID,
        sourceRowId: hostCopyId,
        op: "delete",
      });
      const relayedAfterLocal = yield* db.teamMessageBoardPostReaction.count({
        where: { id: relayedId },
      });

      yield* db.teamMessageBoardPostReaction.delete({ where: { id: fromGuest.id } });

      const originRemoval = yield* applyTo({
        targetPeerId: THIRD_PEER_ID,
        sourceRowId: fromGuest.id,
        op: "delete",
      });
      const relayedAfterOrigin = yield* db.teamMessageBoardPostReaction.count({
        where: { id: relayedId },
      });

      expect(localRemoval).toEqual(ApplyOutcome.skipped({ reason: "not_mirrored" }));
      expect(relayedAfterLocal).toBe(1);
      expect(originRemoval).toEqual(ApplyOutcome.delivered());
      expect(relayedAfterOrigin).toBe(0);
    }).pipe(Effect.provide(reintersectApplyLayer)),
  );
});
