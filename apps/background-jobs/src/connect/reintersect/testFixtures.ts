import type {
  ConnectDelivery,
  ConnectObjectKind,
  ConnectOp,
  Prisma,
} from "@reintersect/database/generatedClient";
import type { JSONContent } from "@tiptap/core";
import { PrismaService, PrismaTransactionClientService } from "@reintersect/database";
import { SANDBOX_ORG_ID } from "@reintersect/database/seedIds";
import { ensureTeamHeadMany } from "@reintersect/database/turnState";
import { createUlid } from "@reintersect/database/ulid";
import { S3TestLayer } from "@reintersect/effect/test";
import { textDocument } from "@reintersect/tiptap/isomorphic";
import { CircleChatFlag } from "@reintersect/zero/mutations";
import { BRUNO_MEMBER_ID, createAllDbsLayer, REINTERSECT_ORG_ID } from "@reintersect/zero/test";
import { Effect, Layer, TestClock } from "effect";
import { CircleTimelineWriter } from "#circleTimeline/writer";
import { ReintersectApplier } from "#connect/applyReintersect";
import { DiscordOriginApplier } from "#connect/discord/applyDiscord";
import { SlackOriginApplier } from "#connect/slack/applySlack";
import { BackgroundJobsTest, BackgroundJobsTestLayer } from "#testFixtures/backgroundJobs";

export const NOW = Date.parse("2026-09-28T12:00:00.000Z");

export const CONNECTION_ID = "mirror-connection";

export const HOST_PEER_ID = "mirror-host-peer";

export const GUEST_PEER_ID = "mirror-guest-peer";

export const SLACK_PEER_ID = "mirror-slack-peer";

export const HOST_TEAM_ID = "mirror-host-team";

export const GUEST_TEAM_ID = "mirror-guest-team";

export const GUEST_MEMBER_ID = "mirror-guest-member";

const GUEST_USER_ID = "mirror-guest-user";

export const minutesAgo = (minutes: number) => new Date(NOW - minutes * 60_000);

const SlackOriginStub = Layer.succeed(
  SlackOriginApplier,
  SlackOriginApplier.make({ apply: () => Effect.dieMessage("unexpected slack origin") }),
);

const DiscordOriginStub = Layer.succeed(
  DiscordOriginApplier,
  DiscordOriginApplier.make({ apply: () => Effect.dieMessage("unexpected discord origin") }),
);

export const reintersectApplyLayer = ReintersectApplier.DefaultWithoutDependencies.pipe(
  Layer.provideMerge(SlackOriginStub),
  Layer.provideMerge(DiscordOriginStub),
  Layer.provideMerge(CircleTimelineWriter.DefaultWithoutDependencies),
  Layer.provideMerge(BackgroundJobsTestLayer),
  Layer.provideMerge(S3TestLayer),
  Layer.provideMerge(createAllDbsLayer({ seed: true })),
);

export const chatFlagLayer = (isEnabled: (organizationId: string) => boolean) =>
  Layer.succeed(
    CircleChatFlag,
    CircleChatFlag.of({ isEnabled: (organizationId) => Effect.succeed(isEnabled(organizationId)) }),
  );

export const reintersectChatApplyLayer = (
  isEnabled: (organizationId: string) => boolean = () => true,
) =>
  ReintersectApplier.DefaultWithoutDependencies.pipe(
    Layer.provideMerge(chatFlagLayer(isEnabled)),
    Layer.provideMerge(SlackOriginStub),
    Layer.provideMerge(DiscordOriginStub),
    Layer.provideMerge(CircleTimelineWriter.DefaultWithoutDependencies),
    Layer.provideMerge(BackgroundJobsTestLayer),
    Layer.provideMerge(S3TestLayer),
    Layer.provideMerge(createAllDbsLayer({ seed: true })),
  );

export const seedConnectedCircles = Effect.gen(function* () {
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
      {
        id: SLACK_PEER_ID,
        connectionId: CONNECTION_ID,
        kind: "slack",
        role: "peer",
        status: "active",
        chatChannelId: "C123",
        displayName: "#launch",
      },
    ],
  });
});

export const inTransaction = <A, E, R>(
  write: (tx: Prisma.TransactionClient) => Effect.Effect<A, E, R>,
) =>
  Effect.gen(function* () {
    const db = yield* PrismaService;

    return yield* db.$transaction(
      Effect.serviceOptional(PrismaTransactionClientService).pipe(
        Effect.orDie,
        Effect.flatMap(write),
      ),
    );
  });

export interface SourcePostOptions {
  readonly text: string;
  readonly createdAt: Date;
  readonly teamId?: string;
  readonly authorActorId?: string;
}

export const createSourcePost = ({
  text,
  createdAt,
  teamId = HOST_TEAM_ID,
  authorActorId = BRUNO_MEMBER_ID,
}: SourcePostOptions) =>
  Effect.gen(function* () {
    const writer = yield* CircleTimelineWriter;

    return yield* inTransaction((tx) =>
      writer.createConversation({
        tx,
        teamId,
        authorActorId,
        title: textDocument("Launch plan"),
        content: textDocument(text),
        createdAt,
      }),
    );
  });

export interface SourceReplyOptions {
  readonly postId: string;
  readonly text: string;
  readonly createdAt: Date;
  readonly authorActorId?: string;
  readonly repliesToId?: string;
  readonly internal?: boolean;
}

export const appendSourceReply = ({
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

export interface DeliveryLookup {
  readonly sourceRowId: string;
  readonly op: ConnectOp;
  readonly targetPeerId: string;
}

export const STRUCTURE_KINDS: ReadonlyArray<ConnectObjectKind> = ["card", "filing", "circleStatus"];

export const deliveryFor = ({ sourceRowId, op, targetPeerId }: DeliveryLookup) =>
  Effect.flatMap(PrismaService, (db) =>
    db.connectDelivery.findFirstOrThrow({
      where: { sourceRowId, op, targetPeerId, objectKind: { notIn: [...STRUCTURE_KINDS] } },
      orderBy: { id: "desc" },
    }),
  );

export interface StructureDeliveryLookup {
  readonly sourceRowId: string;
  readonly objectKind: ConnectObjectKind;
  readonly targetPeerId: string;
}

export const structureDeliveryFor = ({
  sourceRowId,
  objectKind,
  targetPeerId,
}: StructureDeliveryLookup) =>
  Effect.flatMap(PrismaService, (db) =>
    db.connectDelivery.findFirstOrThrow({
      where: { sourceRowId, objectKind, targetPeerId },
      orderBy: { id: "desc" },
    }),
  );

export const applyDelivery = (delivery: ConnectDelivery) =>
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

export const applyToGuest = (sourceRowId: string, op: ConnectOp) =>
  Effect.flatMap(deliveryFor({ sourceRowId, op, targetPeerId: GUEST_PEER_ID }), applyDelivery);

export interface ReplicaLookup {
  readonly originPeerId: string;
  readonly originRowId: string;
  readonly peerId: string;
}

export const replicaFor = ({ originPeerId, originRowId, peerId }: ReplicaLookup) =>
  Effect.gen(function* () {
    const db = yield* PrismaService;

    const object = yield* db.connectObject.findUniqueOrThrow({
      where: { originPeerId_originRowId: { originPeerId, originRowId } },
      select: { id: true, retractedAt: true },
    });
    const replica = yield* db.connectReplica.findUniqueOrThrow({
      where: { objectId_peerId: { objectId: object.id, peerId } },
    });

    return { object, replica };
  });

export const guestMirrorOf = (originRowId: string) =>
  replicaFor({ originPeerId: HOST_PEER_ID, originRowId, peerId: GUEST_PEER_ID });

export const scheduledJobs = Effect.flatMap(
  BackgroundJobsTest,
  ({ getScheduledJobs }) => getScheduledJobs,
);

export interface SourceMessageOptions {
  readonly text: string;
  readonly content?: JSONContent;
  readonly createdAt: Date;
  readonly teamId?: string;
  readonly authorActorId?: string;
  readonly postId?: string | null;
  readonly replyToMessageId?: string | null;
}

export const sendSourceMessage = ({
  text,
  content = textDocument(text),
  createdAt,
  teamId = HOST_TEAM_ID,
  authorActorId = BRUNO_MEMBER_ID,
  postId = null,
  replyToMessageId = null,
}: SourceMessageOptions) =>
  Effect.gen(function* () {
    const writer = yield* CircleTimelineWriter;

    return yield* inTransaction((tx) =>
      writer.appendChatMessage({
        tx,
        teamId,
        authorActorId,
        content,
        createdAt,
        eventId: createUlid(createdAt.getTime()),
        postId,
        replyToMessageId,
      }),
    );
  });
