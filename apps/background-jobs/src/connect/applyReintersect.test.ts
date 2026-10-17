import type { ConnectDelivery, ConnectOp, Prisma } from "@reintersect/database/generatedClient";
import type { JSONContent } from "@tiptap/core";
import { describe, expect, it } from "@effect/vitest";
import { PrismaService, PrismaTransactionClientService } from "@reintersect/database";
import { SANDBOX_ORG_ID } from "@reintersect/database/seedIds";
import { ensureTeamHeadMany } from "@reintersect/database/turnState";
import { PosthogTest, S3TestLayer } from "@reintersect/effect/test";
import {
  documentNode,
  paragraphNode,
  textDocument,
  textNode,
} from "@reintersect/tiptap/isomorphic";
import { BRUNO_MEMBER_ID, createAllDbsLayer, REINTERSECT_ORG_ID } from "@reintersect/zero/test";
import { Array, Effect, Layer, Option, TestClock } from "effect";
import { CircleTimelineWriter } from "#circleTimeline/writer";
import { ReintersectApplier } from "#connect/applyReintersect";
import { DiscordOriginApplier } from "#connect/discord/applyDiscord";
import { SlackOriginApplier } from "#connect/slack/applySlack";
import {
  CROSS_CIRCLE_SECRETS,
  crossCircleDocument,
  UNSHARED_QUOTE_TEXT,
} from "#connect/testFixtures";
import { contentHash } from "#connect/transform";
import {
  ApplyOutcome,
  CONNECT_PARENT_NOT_SHARED_CODE,
  ConnectApplyRetryableError,
  ConnectApplyRowTerminalError,
} from "#connect/types";
import { BackgroundJobsTest, BackgroundJobsTestLayer } from "#testFixtures/backgroundJobs";

const NOW = Date.parse("2026-09-28T12:00:00.000Z");
const CONNECTION_ID = "apply-connection";
const HOST_PEER_ID = "apply-host-peer";
const GUEST_PEER_ID = "apply-guest-peer";
const HOST_TEAM_ID = "apply-host-team";
const GUEST_TEAM_ID = "apply-guest-team";
const GUEST_USER_ID = "apply-guest-user";
const GUEST_MEMBER_ID = "apply-guest-member";
const PRIVATE_TEAM_ID = "apply-private-team";

const minutesAgo = (minutes: number) => new Date(NOW - minutes * 60_000);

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
  yield* db.user.create({
    data: {
      id: GUEST_USER_ID,
      name: "Aaron Boodman",
      email: "aaron@example.com",
      emailVerified: true,
    },
  });
  yield* db.member.create({
    data: {
      id: GUEST_MEMBER_ID,
      organizationId: SANDBOX_ORG_ID,
      userId: GUEST_USER_ID,
      role: "member",
    },
  });
  yield* db.actor.create({
    data: { id: GUEST_MEMBER_ID, kind: "member", memberId: GUEST_MEMBER_ID },
  });
  yield* db.teamMember.create({
    data: { teamId: GUEST_TEAM_ID, memberId: GUEST_MEMBER_ID, role: "owner" },
  });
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

interface SourcePostOptions {
  readonly teamId?: string;
  readonly text: string;
  readonly content?: JSONContent;
  readonly createdAt: Date;
}

const createSourcePost = ({
  teamId = HOST_TEAM_ID,
  text,
  content = textDocument(text),
  createdAt,
}: SourcePostOptions) =>
  Effect.gen(function* () {
    const writer = yield* CircleTimelineWriter;

    return yield* inTransaction((tx) =>
      writer.createConversation({
        tx,
        teamId,
        authorActorId: BRUNO_MEMBER_ID,
        title: textDocument("Launch plan"),
        content,
        createdAt,
      }),
    );
  });

interface SourceReplyOptions {
  readonly postId: string;
  readonly text: string;
  readonly createdAt: Date;
  readonly authorActorId?: string;
  readonly repliesToId?: string;
  readonly internal?: boolean;
}

const appendSourceReply = ({
  text,
  authorActorId = BRUNO_MEMBER_ID,
  ...options
}: SourceReplyOptions) =>
  Effect.gen(function* () {
    const writer = yield* CircleTimelineWriter;

    return yield* inTransaction((tx) =>
      writer.appendReply({ tx, authorActorId, content: textDocument(text), ...options }),
    );
  });

const deliveryFor = (sourceRowId: string, op: ConnectOp) =>
  Effect.flatMap(PrismaService, (db) =>
    db.connectDelivery.findFirstOrThrow({
      where: { sourceRowId, op, objectKind: { notIn: ["card", "filing", "circleStatus"] } },
      orderBy: { id: "desc" },
    }),
  );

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

const replicaFor = (originPeerId: string, originRowId: string, peerId: string) =>
  Effect.gen(function* () {
    const db = yield* PrismaService;

    const object = yield* db.connectObject.findUniqueOrThrow({
      where: { originPeerId_originRowId: { originPeerId, originRowId } },
      select: { id: true, retractedAt: true, rootObjectId: true, parentObjectId: true },
    });
    const replica = yield* db.connectReplica.findUniqueOrThrow({
      where: { objectId_peerId: { objectId: object.id, peerId } },
    });

    return { object, replica };
  });

const mirrorPost = (text: string, createdAt: Date) =>
  Effect.gen(function* () {
    const source = yield* createSourcePost({ text, createdAt });
    const outcome = yield* apply(yield* deliveryFor(source.postId, "insert"));
    const { replica } = yield* replicaFor(HOST_PEER_ID, source.postId, GUEST_PEER_ID);

    expect(outcome).toEqual(ApplyOutcome.delivered());

    return { sourcePostId: source.postId, mirrorPostId: replica.postId ?? "" };
  });

const scheduledJobs = Effect.flatMap(
  BackgroundJobsTest,
  ({ getScheduledJobs }) => getScheduledJobs,
);

describe("ReintersectApplier", () => {
  it.effect("mirrors a new conversation with an external author and replicas", () =>
    Effect.gen(function* () {
      const db = yield* PrismaService;
      const posthog = yield* PosthogTest;

      yield* setup;

      const source = yield* createSourcePost({
        text: "Shipping on Thursday.",
        createdAt: minutesAgo(30),
      });
      const delivery = yield* deliveryFor(source.postId, "insert");
      const before = yield* db.connectDelivery.count({});
      const outcome = yield* apply(delivery);
      const after = yield* db.connectDelivery.count({});
      const origin = yield* replicaFor(HOST_PEER_ID, source.postId, HOST_PEER_ID);
      const target = yield* replicaFor(HOST_PEER_ID, source.postId, GUEST_PEER_ID);
      const mirror = yield* db.teamMessageBoardPost.findUniqueOrThrow({
        where: { id: target.replica.postId ?? "" },
        select: {
          teamId: true,
          title: true,
          content: true,
          createdAt: true,
          author: {
            select: {
              kind: true,
              sourcePeerId: true,
              externalUserId: true,
              externalWorkspaceName: true,
              displayName: true,
            },
          },
        },
      });
      const jobs = yield* scheduledJobs;
      const events = (yield* posthog.getCapturedEvents).filter(
        ({ event }) => event === "connect_conversation_mirrored",
      );

      expect(delivery.targetPeerId).toBe(GUEST_PEER_ID);
      expect(outcome).toEqual(ApplyOutcome.delivered());
      expect(after, "the mirror write is never captured again").toBe(before);
      expect(origin.replica).toMatchObject({ postId: source.postId, state: "live" });
      expect(target.replica).toMatchObject({
        state: "live",
        contentHash: contentHash({
          title: textDocument("Launch plan"),
          content: textDocument("Shipping on Thursday."),
        }),
      });
      expect(mirror).toMatchObject({
        teamId: GUEST_TEAM_ID,
        title: textDocument("Launch plan"),
        content: textDocument("Shipping on Thursday."),
        createdAt: minutesAgo(30),
        author: {
          kind: "external",
          sourcePeerId: HOST_PEER_ID,
          externalUserId: BRUNO_MEMBER_ID,
          externalWorkspaceName: "Reintersect",
        },
      });
      expect(mirror.author.displayName).toEqual(expect.any(String));
      expect(Array.map(jobs, ({ jobId }) => jobId)).toEqual(
        expect.arrayContaining([
          "sync-post-to-meilisearch",
          "extract-post-memories",
          "create-ai-summary-and-notify",
        ]),
      );
      expect(
        Option.getOrUndefined(
          Array.findFirst(jobs, ({ jobId }) => jobId === "create-ai-summary-and-notify"),
        ),
      ).toMatchObject({
        idempotencyKey: `connect-${delivery.id}`,
        payload: {
          teamId: GUEST_TEAM_ID,
          postId: target.replica.postId,
          userId: GUEST_USER_ID,
          orgId: SANDBOX_ORG_ID,
          mentionedMemberIds: [],
        },
      });
      expect(Array.map(events, ({ properties }) => properties)).toMatchObject([
        { target_connection_id: CONNECTION_ID, direction: "outbound", peer_kind: "reintersect" },
      ]);
    }).pipe(Effect.provide(testLayer)),
  );

  it.effect("keeps conversations from outside the connected circle out of the mirror", () =>
    Effect.gen(function* () {
      const db = yield* PrismaService;

      yield* setup;
      yield* db.team.create({
        data: {
          id: PRIVATE_TEAM_ID,
          name: "Secret board",
          emoji: "🔒",
          slug: PRIVATE_TEAM_ID,
          orgId: REINTERSECT_ORG_ID,
          head: { create: { createdAt: new Date() } },
        },
      });

      const secret = yield* createSourcePost({
        teamId: PRIVATE_TEAM_ID,
        text: "The acquisition price is 40M",
        createdAt: minutesAgo(40),
      });
      const shared = yield* mirrorPost("Plan", minutesAgo(35));
      const source = yield* createSourcePost({
        text: "Compare",
        content: crossCircleDocument({
          privatePostId: secret.postId,
          privateTeamId: PRIVATE_TEAM_ID,
          sharedPostId: shared.sourcePostId,
        }),
        createdAt: minutesAgo(30),
      });
      const outcome = yield* apply(yield* deliveryFor(source.postId, "insert"));
      const { replica } = yield* replicaFor(HOST_PEER_ID, source.postId, GUEST_PEER_ID);
      const mirror = yield* db.teamMessageBoardPost.findUniqueOrThrow({
        where: { id: replica.postId ?? "" },
        select: { content: true },
      });

      expect(outcome).toEqual(ApplyOutcome.delivered());
      expect(mirror.content).toEqual(
        documentNode([
          paragraphNode([
            textNode("Compare "),
            textNode("a conversation"),
            textNode(" with "),
            textNode("Launch plan"),
            textNode(" from "),
            textNode("a circle"),
            textNode(" and "),
            textNode("a conversation"),
          ]),
          { type: "blockquote", content: [paragraphNode([textNode(UNSHARED_QUOTE_TEXT)])] },
        ]),
      );
      expect(JSON.stringify(mirror.content)).not.toMatch(CROSS_CIRCLE_SECRETS);
    }).pipe(Effect.provide(testLayer)),
  );

  it.effect("mirrors replies and sub-replies under the mapped parents", () =>
    Effect.gen(function* () {
      const db = yield* PrismaService;

      yield* setup;

      const { sourcePostId, mirrorPostId } = yield* mirrorPost("Plan", minutesAgo(30));
      const top = yield* appendSourceReply({
        postId: sourcePostId,
        text: "First",
        createdAt: minutesAgo(20),
      });

      expect(yield* apply(yield* deliveryFor(top.commentId, "insert"))).toEqual(
        ApplyOutcome.delivered(),
      );

      const nested = yield* appendSourceReply({
        postId: sourcePostId,
        text: "Nested",
        createdAt: minutesAgo(10),
        repliesToId: top.commentId,
      });

      expect(yield* apply(yield* deliveryFor(nested.commentId, "insert"))).toEqual(
        ApplyOutcome.delivered(),
      );

      const topMirror = yield* replicaFor(HOST_PEER_ID, top.commentId, GUEST_PEER_ID);
      const nestedMirror = yield* replicaFor(HOST_PEER_ID, nested.commentId, GUEST_PEER_ID);
      const comments = yield* db.teamMessageBoardPostComment.findMany({
        where: { postId: mirrorPostId },
        orderBy: { createdAt: "asc" },
        select: { id: true, content: true, repliesToId: true, createdAt: true },
      });
      const notifications = Array.filter(
        yield* scheduledJobs,
        ({ jobId }) => jobId === "create-comment-notifications",
      );

      expect(nestedMirror.object.parentObjectId).toBe(topMirror.object.id);
      expect(comments).toEqual([
        {
          id: topMirror.replica.commentId,
          content: textDocument("First"),
          repliesToId: null,
          createdAt: minutesAgo(20),
        },
        {
          id: nestedMirror.replica.commentId,
          content: textDocument("Nested"),
          repliesToId: topMirror.replica.commentId,
          createdAt: minutesAgo(10),
        },
      ]);
      expect(Array.map(notifications, ({ payload }) => payload)).toMatchObject([
        { commentId: topMirror.replica.commentId, mentionedMemberIds: [] },
        { commentId: nestedMirror.replica.commentId, repliesToId: topMirror.replica.commentId },
      ]);
    }).pipe(Effect.provide(testLayer)),
  );

  it.effect("delivers a guest reply on a mirror back to the original conversation", () =>
    Effect.gen(function* () {
      const db = yield* PrismaService;

      yield* setup;

      const { sourcePostId, mirrorPostId } = yield* mirrorPost("Plan", minutesAgo(30));
      const guestReply = yield* appendSourceReply({
        postId: mirrorPostId,
        text: "From the guest side",
        createdAt: minutesAgo(5),
        authorActorId: GUEST_MEMBER_ID,
      });
      const delivery = yield* deliveryFor(guestReply.commentId, "insert");
      const outcome = yield* apply(delivery);
      const { replica } = yield* replicaFor(GUEST_PEER_ID, guestReply.commentId, HOST_PEER_ID);
      const hostReply = yield* db.teamMessageBoardPostComment.findUniqueOrThrow({
        where: { id: replica.commentId ?? "" },
        select: {
          postId: true,
          content: true,
          author: {
            select: { kind: true, sourcePeerId: true, externalUserId: true, displayName: true },
          },
        },
      });

      expect(delivery.targetPeerId).toBe(HOST_PEER_ID);
      expect(outcome).toEqual(ApplyOutcome.delivered());
      expect(hostReply).toEqual({
        postId: sourcePostId,
        content: textDocument("From the guest side"),
        author: {
          kind: "external",
          sourcePeerId: GUEST_PEER_ID,
          externalUserId: GUEST_MEMBER_ID,
          displayName: "Aaron Boodman",
        },
      });
    }).pipe(Effect.provide(testLayer)),
  );

  it.effect("applies an edit once and skips an unchanged hash", () =>
    Effect.gen(function* () {
      const db = yield* PrismaService;

      yield* setup;

      const { sourcePostId, mirrorPostId } = yield* mirrorPost("Thursday", minutesAgo(30));

      yield* db.teamMessageBoardPost.update({
        where: { id: sourcePostId },
        data: { content: textDocument("Friday"), editedAt: minutesAgo(1) },
      });

      const edit = yield* deliveryFor(sourcePostId, "update");
      const first = yield* apply(edit);
      const second = yield* apply(edit);
      const mirror = yield* db.teamMessageBoardPost.findUniqueOrThrow({
        where: { id: mirrorPostId },
        select: { content: true, editedAt: true },
      });

      expect(first).toEqual(ApplyOutcome.delivered());
      expect(second).toEqual(ApplyOutcome.skipped({ reason: "unchanged" }));
      expect(mirror).toEqual({ content: textDocument("Friday"), editedAt: minutesAgo(1) });
    }).pipe(Effect.provide(testLayer)),
  );

  it.effect("retracts a deleted conversation", () =>
    Effect.gen(function* () {
      const db = yield* PrismaService;
      const writer = yield* CircleTimelineWriter;

      yield* setup;

      const { sourcePostId, mirrorPostId } = yield* mirrorPost("Plan", minutesAgo(30));

      yield* inTransaction((tx) => writer.deleteConversation({ tx, postId: sourcePostId }));

      const outcome = yield* apply(yield* deliveryFor(sourcePostId, "delete"));
      const mirror = yield* db.teamMessageBoardPost.findUnique({ where: { id: mirrorPostId } });
      const { object, replica } = yield* replicaFor(HOST_PEER_ID, sourcePostId, GUEST_PEER_ID);
      const jobs = yield* scheduledJobs;

      expect(outcome).toEqual(ApplyOutcome.delivered());
      expect(mirror).toBeNull();
      expect(object.retractedAt).toEqual(new Date(NOW));
      expect(replica.state).toBe("retracted");
      expect(Array.map(jobs, ({ jobId }) => jobId)).toContain("remove-notifications");
    }).pipe(Effect.provide(testLayer)),
  );

  it.effect("keeps internal replies and app-stream conversations local", () =>
    Effect.gen(function* () {
      const db = yield* PrismaService;

      yield* setup;

      const { sourcePostId } = yield* mirrorPost("Plan", minutesAgo(30));
      const internal = yield* appendSourceReply({
        postId: sourcePostId,
        text: "Members only",
        createdAt: minutesAgo(10),
        internal: true,
      });
      const appPost = yield* createSourcePost({ text: "From an app", createdAt: minutesAgo(5) });

      yield* db.appStream.create({
        data: { id: "apply-stream", teamId: HOST_TEAM_ID, name: "CI" },
      });
      yield* db.teamMessageBoardPost.update({
        where: { id: appPost.postId },
        data: { appStreamId: "apply-stream" },
      });

      expect(yield* apply(yield* deliveryFor(internal.commentId, "insert"))).toEqual(
        ApplyOutcome.skipped({ reason: "internal" }),
      );
      expect(yield* apply(yield* deliveryFor(appPost.postId, "insert"))).toEqual(
        ApplyOutcome.skipped({ reason: "app_stream" }),
      );
    }).pipe(Effect.provide(testLayer)),
  );

  it.effect("skips repeated, finished and orphaned deliveries", () =>
    Effect.gen(function* () {
      const db = yield* PrismaService;

      yield* setup;

      const source = yield* createSourcePost({ text: "Plan", createdAt: minutesAgo(30) });
      const insert = yield* deliveryFor(source.postId, "insert");
      const first = yield* apply(insert);
      const repeated = yield* apply(insert);

      yield* db.connectDelivery.update({ where: { id: insert.id }, data: { state: "delivered" } });

      const finished = yield* apply(insert);
      const unmirrored = yield* createSourcePost({ text: "Not yet", createdAt: minutesAgo(20) });
      const orphan = yield* appendSourceReply({
        postId: unmirrored.postId,
        text: "Too early",
        createdAt: minutesAgo(10),
      });
      const orphaned = yield* apply(yield* deliveryFor(orphan.commentId, "insert"));

      expect(first).toEqual(ApplyOutcome.delivered());
      expect(repeated).toEqual(ApplyOutcome.skipped({ reason: "already_applied" }));
      expect(finished).toEqual(ApplyOutcome.skipped({ reason: "not_pending" }));
      expect(orphaned).toEqual(ApplyOutcome.skipped({ reason: CONNECT_PARENT_NOT_SHARED_CODE }));
    }).pipe(Effect.provide(testLayer)),
  );

  it.effect("retries when the delivery row cannot be locked", () =>
    Effect.gen(function* () {
      const db = yield* PrismaService;

      yield* setup;

      const source = yield* createSourcePost({ text: "Plan", createdAt: minutesAgo(30) });
      const insert = yield* deliveryFor(source.postId, "insert");

      yield* db.connectDelivery.delete({ where: { id: insert.id } });

      const error = yield* Effect.flip(apply(insert));

      expect(error).toEqual(new ConnectApplyRetryableError({ code: "delivery_locked" }));
    }).pipe(Effect.provide(testLayer)),
  );

  it.effect("dead-letters a delivery whose connection lost its secret", () =>
    Effect.gen(function* () {
      const db = yield* PrismaService;

      yield* setup;

      const source = yield* createSourcePost({ text: "Plan", createdAt: minutesAgo(30) });

      yield* db.teamConnectionSecret.delete({ where: { connectionId: CONNECTION_ID } });

      const error = yield* Effect.flip(apply(yield* deliveryFor(source.postId, "insert")));

      expect(error).toEqual(
        new ConnectApplyRowTerminalError({ code: "connection_secret_missing" }),
      );
    }).pipe(Effect.provide(testLayer)),
  );

  it.effect("marks a reply dead when its conversation's own delivery died", () =>
    Effect.gen(function* () {
      const db = yield* PrismaService;

      yield* setup;

      const source = yield* createSourcePost({ text: "Plan", createdAt: minutesAgo(30) });

      yield* db.connectDelivery.update({
        where: { id: (yield* deliveryFor(source.postId, "insert")).id },
        data: { state: "dead", lastErrorCode: "invalid_title" },
      });

      const reply = yield* appendSourceReply({
        postId: source.postId,
        text: "Under a dead conversation",
        createdAt: minutesAgo(10),
      });
      const error = yield* Effect.flip(apply(yield* deliveryFor(reply.commentId, "insert")));

      expect(error).toEqual(new ConnectApplyRowTerminalError({ code: "parent_unavailable" }));
    }).pipe(Effect.provide(testLayer)),
  );

  it.effect("skips a public reply under an internal reply", () =>
    Effect.gen(function* () {
      yield* setup;

      const { sourcePostId } = yield* mirrorPost("Plan", minutesAgo(30));
      const internal = yield* appendSourceReply({
        postId: sourcePostId,
        text: "Members only",
        createdAt: minutesAgo(20),
        internal: true,
      });

      yield* apply(yield* deliveryFor(internal.commentId, "insert"));

      const answer = yield* appendSourceReply({
        postId: sourcePostId,
        text: "Public answer",
        createdAt: minutesAgo(10),
        repliesToId: internal.commentId,
      });
      const outcome = yield* apply(yield* deliveryFor(answer.commentId, "insert"));

      expect(outcome).toEqual(ApplyOutcome.skipped({ reason: CONNECT_PARENT_NOT_SHARED_CODE }));
    }).pipe(Effect.provide(testLayer)),
  );

  it.effect("marks a locally deleted mirror removed and skips replies under it", () =>
    Effect.gen(function* () {
      const writer = yield* CircleTimelineWriter;

      yield* setup;

      const { sourcePostId, mirrorPostId } = yield* mirrorPost("Plan", minutesAgo(30));

      yield* inTransaction((tx) => writer.deleteConversation({ tx, postId: mirrorPostId }));

      const reply = yield* appendSourceReply({
        postId: sourcePostId,
        text: "After the guest removed it",
        createdAt: minutesAgo(10),
      });
      const outcome = yield* apply(yield* deliveryFor(reply.commentId, "insert"));
      const { replica } = yield* replicaFor(HOST_PEER_ID, sourcePostId, GUEST_PEER_ID);

      expect(outcome).toEqual(ApplyOutcome.skipped({ reason: CONNECT_PARENT_NOT_SHARED_CODE }));
      expect(replica).toMatchObject({ postId: null, state: "removedLocally" });
    }).pipe(Effect.provide(testLayer)),
  );
});
