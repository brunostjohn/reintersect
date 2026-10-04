import type { Prisma } from "@reintersect/database";
import { describe, expect, it } from "@effect/vitest";
import { PrismaService } from "@reintersect/database";
import { BRUNO_MEMBER_ID, REINTERSECT_ORG_ID } from "@reintersect/database/seedIds";
import { textDocument } from "@reintersect/tiptap/isomorphic";
import { Array, Effect, Order } from "effect";
import { createServerTestLayer } from "#__test__/index";
import { insertBackfillDeliveries } from "./backfill";

const NOW = Date.parse("2026-09-28T12:00:00.000Z");
const TEAM_ID = "backfill-team";
const CONNECTION_ID = "backfill-connection";
const HOST_PEER_ID = "backfill-host";
const TARGET_PEER_ID = "backfill-target";
const POST_ID = "backfill-post";

const ServerLayer = createServerTestLayer({ seed: true });

const call = (id: string, data: Partial<Prisma.CallUncheckedCreateInput>) => ({
  id,
  organizationId: REINTERSECT_ORG_ID,
  teamId: TEAM_ID,
  postId: POST_ID,
  createdById: BRUNO_MEMBER_ID,
  shareToken: `${id}-share`,
  roomName: `call_${id}`,
  createdAt: new Date(NOW - 60 * 60_000),
  ...data,
});

const setup = Effect.gen(function* () {
  const db = yield* PrismaService;

  yield* db.team.create({
    data: { id: TEAM_ID, name: "Launch", emoji: "🚀", slug: TEAM_ID, orgId: REINTERSECT_ORG_ID },
  });
  yield* db.teamMessageBoardPost.create({
    data: {
      id: POST_ID,
      teamId: TEAM_ID,
      authorId: BRUNO_MEMBER_ID,
      title: textDocument("Launch plan"),
      content: textDocument("Pricing page"),
      createdAt: new Date(NOW - 2 * 60 * 60_000),
    },
  });
  yield* db.call.createMany({
    data: [
      call("upcoming", { status: "scheduled", scheduledFor: new Date(NOW + 60 * 60_000) }),
      call("overdue", { status: "scheduled", scheduledFor: new Date(NOW - 60 * 60_000) }),
      call("live", { status: "live", startedAt: new Date(NOW - 5 * 60_000) }),
      call("summarized", { status: "ended", processingStatus: "ready" }),
      call("unsummarized", { status: "ended", processingStatus: "failed" }),
      call("recap-deleted", {
        status: "ended",
        processingStatus: "ready",
        recapDeletedAt: new Date(NOW),
      }),
      call("cancelled", { status: "cancelled" }),
    ],
  });
  yield* db.teamConnection.create({ data: { id: CONNECTION_ID, status: "active" } });
  yield* db.teamConnectionPeer.createMany({
    data: [
      {
        id: HOST_PEER_ID,
        connectionId: CONNECTION_ID,
        kind: "reintersect",
        role: "host",
        status: "active",
        teamId: TEAM_ID,
        displayName: "Reintersect",
      },
      {
        id: TARGET_PEER_ID,
        connectionId: CONNECTION_ID,
        kind: "reintersect",
        role: "peer",
        status: "active",
        displayName: "Sandbox",
      },
    ],
  });
});

describe("insertBackfillDeliveries", () => {
  it.effect("queues the conversation's open and summarized calls after it", () =>
    Effect.gen(function* () {
      const db = yield* PrismaService;

      yield* setup;
      yield* insertBackfillDeliveries({
        connectionId: CONNECTION_ID,
        sourcePeerId: HOST_PEER_ID,
        targetPeerId: TARGET_PEER_ID,
        teamId: TEAM_ID,
        backfill: "all",
        now: NOW,
      });

      const rows = yield* db.connectDelivery.findMany({
        where: { targetPeerId: TARGET_PEER_ID, op: "backfill" },
        orderBy: { id: "asc" },
        select: { objectKind: true, sourceRowId: true, sourceRootId: true },
      });

      expect(Array.map(rows, ({ objectKind }) => objectKind)).toEqual([
        "post",
        "call",
        "call",
        "call",
      ]);
      expect(
        Array.sort(
          Array.map(Array.drop(rows, 1), ({ sourceRowId }) => sourceRowId),
          Order.string,
        ),
      ).toEqual(["live", "summarized", "upcoming"]);
      expect(Array.every(rows, ({ sourceRootId }) => sourceRootId === POST_ID)).toBe(true);
    }).pipe(Effect.provide(ServerLayer)),
  );

  it.effect("queues reactions after the conversation or reply they are on", () =>
    Effect.gen(function* () {
      const db = yield* PrismaService;

      yield* setup;

      const teamMember = yield* db.teamMember.create({
        data: { teamId: TEAM_ID, memberId: BRUNO_MEMBER_ID, role: "owner" },
      });

      yield* db.teamMessageBoardPostComment.create({
        data: {
          id: "backfill-reply",
          postId: POST_ID,
          authorId: BRUNO_MEMBER_ID,
          content: textDocument("Looks good"),
          createdAt: new Date(NOW - 90 * 60_000),
        },
      });
      yield* db.actor.createMany({
        data: [
          {
            id: "backfill-slack-actor",
            kind: "external",
            sourcePeerId: TARGET_PEER_ID,
            externalUserId: "U1",
            displayName: "Aaron",
          },
          { id: "backfill-agent-actor", kind: "agent", displayName: "Agent" },
        ],
      });
      yield* db.teamMessageBoardPostReaction.createMany({
        data: [
          {
            id: "reaction-member",
            postId: POST_ID,
            createdByTeamMemberId: teamMember.id,
            emoji: "👍",
          },
          { id: "reaction-agent", postId: POST_ID, actorId: "backfill-agent-actor", emoji: "👀" },
        ],
      });
      yield* db.teamMessageBoardPostCommentReaction.create({
        data: {
          id: "reaction-external",
          commentId: "backfill-reply",
          actorId: "backfill-slack-actor",
          emoji: "🎉",
        },
      });
      yield* insertBackfillDeliveries({
        connectionId: CONNECTION_ID,
        sourcePeerId: HOST_PEER_ID,
        targetPeerId: TARGET_PEER_ID,
        teamId: TEAM_ID,
        backfill: "all",
        now: NOW,
      });

      const rows = yield* db.connectDelivery.findMany({
        where: { targetPeerId: TARGET_PEER_ID, op: "backfill", objectKind: { not: "call" } },
        orderBy: { id: "asc" },
        select: { objectKind: true, sourceRowId: true, sourceRootId: true },
      });

      expect(rows).toEqual([
        { objectKind: "post", sourceRowId: POST_ID, sourceRootId: POST_ID },
        { objectKind: "reaction", sourceRowId: "reaction-member", sourceRootId: POST_ID },
        { objectKind: "reply", sourceRowId: "backfill-reply", sourceRootId: POST_ID },
        { objectKind: "reaction", sourceRowId: "reaction-external", sourceRootId: POST_ID },
      ]);
    }).pipe(Effect.provide(ServerLayer)),
  );
});
