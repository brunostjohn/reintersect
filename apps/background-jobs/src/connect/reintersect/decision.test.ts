import type { ConnectDelivery } from "@reintersect/database/generatedClient";
import { describe, expect, it } from "@effect/vitest";
import { PrismaService, PrismaTransactionClientService } from "@reintersect/database";
import { SANDBOX_ORG_ID } from "@reintersect/database/seedIds";
import { ensureTeamHeadMany } from "@reintersect/database/turnState";
import { PosthogTest, S3TestLayer } from "@reintersect/effect/test";
import { textDocument } from "@reintersect/tiptap/isomorphic";
import { BRUNO_MEMBER_ID, createAllDbsLayer, REINTERSECT_ORG_ID } from "@reintersect/zero/test";
import { Array, Effect, Layer, TestClock } from "effect";
import { CircleTimelineWriter } from "#circleTimeline/writer";
import { ReintersectApplier } from "#connect/applyReintersect";
import { enqueueDecisionDeliveries } from "#connect/decisionCard";
import { DiscordOriginApplier } from "#connect/discord/applyDiscord";
import { SlackOriginApplier } from "#connect/slack/applySlack";
import {
  ApplyOutcome,
  CONNECT_PARENT_NOT_SHARED_CODE,
  ConnectApplyRowTerminalError,
} from "#connect/types";
import { BackgroundJobsTest, BackgroundJobsTestLayer } from "#testFixtures/backgroundJobs";

const NOW = Date.parse("2026-09-28T12:00:00.000Z");
const CONNECTION_ID = "decision-connection";
const HOST_PEER_ID = "decision-host-peer";
const GUEST_PEER_ID = "decision-guest-peer";
const HOST_TEAM_ID = "decision-host-team";
const GUEST_TEAM_ID = "decision-guest-team";

const SlackOriginStub = Layer.succeed(
  SlackOriginApplier,
  SlackOriginApplier.make({ apply: () => Effect.dieMessage("unexpected slack origin") }),
);

const DiscordOriginStub = Layer.succeed(
  DiscordOriginApplier,
  DiscordOriginApplier.make({ apply: () => Effect.dieMessage("unexpected discord origin") }),
);

const testLayer = ReintersectApplier.DefaultWithoutDependencies.pipe(
  Layer.provideMerge(SlackOriginStub),
  Layer.provideMerge(DiscordOriginStub),
  Layer.provideMerge(CircleTimelineWriter.DefaultWithoutDependencies),
  Layer.provideMerge(BackgroundJobsTestLayer),
  Layer.provideMerge(S3TestLayer),
  Layer.provideMerge(createAllDbsLayer({ seed: true })),
);

const setup = Effect.gen(function* () {
  const db = yield* PrismaService;

  yield* TestClock.setTime(NOW);
  yield* db.team.createMany({
    data: [
      {
        id: HOST_TEAM_ID,
        name: "Launch",
        emoji: "🚀",
        slug: HOST_TEAM_ID,
        orgId: REINTERSECT_ORG_ID,
      },
      {
        id: GUEST_TEAM_ID,
        name: "Launch",
        emoji: "🚀",
        slug: GUEST_TEAM_ID,
        orgId: SANDBOX_ORG_ID,
      },
    ],
  });
  yield* ensureTeamHeadMany([HOST_TEAM_ID, GUEST_TEAM_ID]);
  yield* db.teamConnection.create({
    data: {
      id: CONNECTION_ID,
      status: "active",
      hostPeerId: HOST_PEER_ID,
      createdByMemberId: BRUNO_MEMBER_ID,
      secret: { create: { linkNonce: "nonce" } },
    },
  });
  yield* db.teamConnectionPeer.createMany({
    data: [
      {
        id: HOST_PEER_ID,
        connectionId: CONNECTION_ID,
        kind: "reintersect",
        role: "host",
        status: "active",
        teamId: HOST_TEAM_ID,
        organizationId: REINTERSECT_ORG_ID,
        displayName: "Reintersect",
        avatarUrl: "https://cdn.example.com/reintersect.png",
      },
      {
        id: GUEST_PEER_ID,
        connectionId: CONNECTION_ID,
        kind: "reintersect",
        role: "peer",
        status: "active",
        teamId: GUEST_TEAM_ID,
        organizationId: SANDBOX_ORG_ID,
        displayName: "Sandbox",
      },
    ],
  });
});

const createSourcePost = Effect.gen(function* () {
  const db = yield* PrismaService;
  const writer = yield* CircleTimelineWriter;

  return yield* db.$transaction(
    Effect.serviceOptional(PrismaTransactionClientService).pipe(
      Effect.orDie,
      Effect.flatMap((tx) =>
        writer.createConversation({
          tx,
          teamId: HOST_TEAM_ID,
          authorActorId: BRUNO_MEMBER_ID,
          title: textDocument("Launch plan"),
          content: textDocument("Shipping on Thursday."),
          createdAt: new Date(NOW - 60 * 60_000),
        }),
      ),
    ),
  );
});

const createDecision = (postId: string) =>
  Effect.gen(function* () {
    const db = yield* PrismaService;

    yield* db.teamMessageBoardPostDecisionRun.create({
      data: { id: "decision-run", postId, status: "published" },
    });
    yield* db.teamMessageBoardPostDecision.create({
      data: {
        id: "decision-card",
        postId,
        sourceRunId: "decision-run",
        titleText: "Ship the digest on Thursday",
        summaryText: "The beta cohort is ready.",
        document: textDocument("The beta cohort is ready."),
        crossable: true,
        resolvedById: BRUNO_MEMBER_ID,
        participants: {
          create: [{ memberId: BRUNO_MEMBER_ID, role: "action_owner", rank: 0 }],
        },
      },
    });
    yield* db.teamMessageBoardPost.update({
      where: { id: postId },
      data: { currentDecisionId: "decision-card" },
    });
    yield* enqueueDecisionDeliveries({ decisionId: "decision-card", postId });
  });

const apply = (delivery: ConnectDelivery) =>
  Effect.gen(function* () {
    const db = yield* PrismaService;
    const applier = yield* ReintersectApplier;

    const sourcePeer = yield* db.teamConnectionPeer.findUniqueOrThrow({
      where: { id: delivery.sourcePeerId },
    });
    const targetPeer = yield* db.teamConnectionPeer.findUniqueOrThrow({
      where: { id: delivery.targetPeerId },
    });

    return yield* applier.apply({ delivery, sourcePeer, targetPeer });
  });

const deliveryFor = (sourceRowId: string, objectKind: "post" | "decision") =>
  Effect.flatMap(PrismaService, (db) =>
    db.connectDelivery.findFirstOrThrow({
      where: { sourceRowId, objectKind, op: "insert", targetPeerId: GUEST_PEER_ID },
    }),
  );

describe("applyDecisionToReintersect", () => {
  it.effect("appends the card to the mirrored conversation as the connection", () =>
    Effect.gen(function* () {
      const db = yield* PrismaService;
      const posthog = yield* PosthogTest;
      const jobs = yield* BackgroundJobsTest;

      yield* setup;

      const source = yield* createSourcePost;

      expect(yield* apply(yield* deliveryFor(source.postId, "post"))).toEqual(
        ApplyOutcome.delivered(),
      );

      yield* createDecision(source.postId);

      const delivery = yield* deliveryFor("decision-card", "decision");
      const outcome = yield* apply(delivery);
      const conversation = yield* db.connectObject.findUniqueOrThrow({
        where: {
          originPeerId_originRowId: { originPeerId: HOST_PEER_ID, originRowId: source.postId },
        },
        select: { id: true, replicas: { where: { peerId: GUEST_PEER_ID } } },
      });
      const card = yield* db.connectObject.findUniqueOrThrow({
        where: {
          originPeerId_originRowId: { originPeerId: HOST_PEER_ID, originRowId: "decision-card" },
        },
        select: {
          kind: true,
          rootObjectId: true,
          parentObjectId: true,
          replicas: { select: { peerId: true, commentId: true, state: true } },
        },
      });
      const reply = yield* db.teamMessageBoardPostComment.findUniqueOrThrow({
        where: { id: card.replicas[0]?.commentId ?? "" },
        select: {
          postId: true,
          content: true,
          repliesToId: true,
          author: {
            select: {
              kind: true,
              sourcePeerId: true,
              externalUserId: true,
              displayName: true,
              avatarUrl: true,
              externalWorkspaceName: true,
            },
          },
        },
      });
      const host = yield* db.organization.findUniqueOrThrow({
        where: { id: REINTERSECT_ORG_ID },
        select: { name: true },
      });
      const scheduled = Array.map(yield* jobs.getScheduledJobs, ({ jobId }) => jobId);
      const events = (yield* posthog.getCapturedEvents).filter(
        ({ event }) => event === "connect_decision_card_posted",
      );

      expect(outcome).toEqual(ApplyOutcome.delivered());
      expect(card).toMatchObject({
        kind: "decision",
        rootObjectId: conversation.id,
        parentObjectId: conversation.id,
        replicas: [{ peerId: GUEST_PEER_ID, state: "live" }],
      });
      expect(reply).toMatchObject({
        postId: conversation.replicas[0]?.postId,
        repliesToId: null,
        author: {
          kind: "external",
          sourcePeerId: HOST_PEER_ID,
          externalUserId: `system:${CONNECTION_ID}`,
          displayName: host.name,
          avatarUrl: "https://cdn.example.com/reintersect.png",
          externalWorkspaceName: host.name,
        },
      });
      expect(reply.content).toMatchObject({
        type: "doc",
        content: [
          { type: "heading", content: [{ text: "Decision" }] },
          { type: "paragraph", content: [{ text: "Ship the digest on Thursday" }] },
          { type: "paragraph", content: [{ text: "The beta cohort is ready." }] },
          { type: "paragraph" },
        ],
      });
      expect(JSON.stringify(reply.content)).not.toMatch(/\/connect\//u);
      expect(scheduled).toContain("sync-comment-to-meilisearch");
      expect(scheduled).not.toContain("create-comment-notifications");
      expect(Array.map(events, ({ properties }) => properties)).toMatchObject([
        { target_connection_id: CONNECTION_ID, peer_kind: "reintersect" },
      ]);
    }).pipe(Effect.provide(testLayer)),
  );

  it.effect("treats a re-delivery as already applied", () =>
    Effect.gen(function* () {
      const db = yield* PrismaService;

      yield* setup;

      const source = yield* createSourcePost;

      yield* apply(yield* deliveryFor(source.postId, "post"));
      yield* createDecision(source.postId);

      const delivery = yield* deliveryFor("decision-card", "decision");

      yield* apply(delivery);

      const again = yield* apply(delivery);
      const cards = yield* db.teamMessageBoardPostComment.count({
        where: { author: { externalUserId: `system:${CONNECTION_ID}` } },
      });

      expect(again).toEqual(ApplyOutcome.skipped({ reason: "already_applied" }));
      expect(cards).toBe(1);
    }).pipe(Effect.provide(testLayer)),
  );

  it.effect("skips a card whose conversation was never shared", () =>
    Effect.gen(function* () {
      yield* setup;

      const source = yield* createSourcePost;

      yield* createDecision(source.postId);

      const outcome = yield* apply(yield* deliveryFor("decision-card", "decision"));

      expect(outcome).toEqual(ApplyOutcome.skipped({ reason: CONNECT_PARENT_NOT_SHARED_CODE }));
    }).pipe(Effect.provide(testLayer)),
  );

  it.effect("marks a card dead when its conversation's own delivery died", () =>
    Effect.gen(function* () {
      const db = yield* PrismaService;

      yield* setup;

      const source = yield* createSourcePost;

      yield* createDecision(source.postId);
      yield* db.connectDelivery.update({
        where: { id: (yield* deliveryFor(source.postId, "post")).id },
        data: { state: "dead", lastErrorCode: "invalid_title" },
      });

      const error = yield* Effect.flip(apply(yield* deliveryFor("decision-card", "decision")));

      expect(error).toEqual(new ConnectApplyRowTerminalError({ code: "parent_unavailable" }));
    }).pipe(Effect.provide(testLayer)),
  );
});
