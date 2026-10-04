import type { ConnectBurstStatePayload } from "@reintersect/database";
import type { InboundMessage, PlaceMessageOptions, SlackApplyContext } from "#connect/slack/types";
import { PrismaService } from "@reintersect/database";
import { Prisma } from "@reintersect/database/generatedClient";
import { Array, Duration, Effect, Option } from "effect";
import { ensureObject } from "#connect/replicas";
import { Placement, SLACK_BURST_WINDOW } from "#connect/slack/types";
import { CONNECT_LOCAL_AUTHOR_KINDS, CONNECT_SHARED_REPLY_WHERE } from "#services/connectedCircles";

interface SlackReplicaOptions {
  readonly objectId: string;
  readonly peerId: string;
  readonly slackTs: string;
  readonly slackAnchorTs: string;
  readonly burstState?: ConnectBurstStatePayload;
}

const ensureSlackReplica = Effect.fn("connect.slack.ensureSlackReplica")(function* ({
  objectId,
  peerId,
  ...row
}: SlackReplicaOptions) {
  const db = yield* PrismaService;

  yield* db.connectReplica.upsert({
    where: { objectId_peerId: { objectId, peerId } },
    create: { objectId, peerId, ...row },
    update: {},
    select: { id: true },
  });
});

export const lockSlackPeer = Effect.fn("connect.slack.lockPeer")(function* (peerId: string) {
  const db = yield* PrismaService;

  yield* db.$queryRaw(
    Prisma.sql`SELECT "id" FROM "TeamConnectionPeer" WHERE "id" = ${peerId} FOR NO KEY UPDATE`,
  );
});

export const hasReintersectReply = Effect.fn("connect.slack.hasReintersectReply")(function* (
  objectId: string,
  slackPeerId: string,
) {
  const db = yield* PrismaService;

  const replies = yield* db.teamMessageBoardPostComment.count({
    where: {
      ...CONNECT_SHARED_REPLY_WHERE,
      post: { connectReplica: { is: { objectId } } },
      AND: [
        {
          author: {
            kind: { notIn: [...CONNECT_LOCAL_AUTHOR_KINDS] },
            OR: [{ sourcePeerId: null }, { sourcePeerId: { not: slackPeerId } }],
          },
        },
      ],
    },
  });

  return replies > 0;
});

const openBurst = Effect.fn("connect.slack.openBurst")(function* (
  slackPeerId: string,
  createdAt: Date,
) {
  const db = yield* PrismaService;

  const latest = yield* db.connectReplica.findFirst({
    where: {
      peerId: slackPeerId,
      object: { originPeerId: slackPeerId, kind: "post", retractedAt: null },
    },
    orderBy: { slackTs: "desc" },
    select: { id: true, objectId: true, burstState: true },
  });
  const candidate = Option.flatMap(Option.fromNullable(latest), ({ burstState, ...row }) =>
    Option.map(
      Option.filter(
        Option.fromNullable(burstState),
        ({ openUntil }) => Date.parse(openUntil) > createdAt.getTime(),
      ),
      (state) => ({ ...row, state }),
    ),
  );

  if (Option.isNone(candidate)) return candidate;

  const closed = yield* hasReintersectReply(candidate.value.objectId, slackPeerId);

  return Option.filter(candidate, () => !closed);
});

const joinBurst = Effect.fn("connect.slack.joinBurst")(function* (
  { delivery, sourcePeer }: SlackApplyContext,
  message: InboundMessage,
) {
  const db = yield* PrismaService;

  const burst = yield* openBurst(sourcePeer.id, message.createdAt);

  if (Option.isNone(burst)) return Option.none<Placement>();

  const { id, objectId, state } = burst.value;
  const object = yield* ensureObject({
    connectionId: delivery.connectionId,
    originPeerId: sourcePeer.id,
    originRowId: message.ts,
    kind: "reply",
    rootObjectId: objectId,
    parentObjectId: objectId,
  });

  yield* ensureSlackReplica({
    objectId: object.id,
    peerId: sourcePeer.id,
    slackTs: message.ts,
    slackAnchorTs: state.anchorTs,
  });
  yield* db.connectReplica.update({
    where: { id },
    data: {
      burstState: { ...state, memberTs: Array.append(state.memberTs, message.ts) },
    },
  });

  return Option.some(
    Placement.Reply({
      objectId: object.id,
      rootObjectId: objectId,
      anchorTs: state.anchorTs,
      joinedBurst: true,
    }),
  );
});

const openConversation = Effect.fn("connect.slack.openConversation")(function* ({
  context: { delivery, sourcePeer },
  message,
  provisionalTitle,
}: PlaceMessageOptions) {
  const object = yield* ensureObject({
    connectionId: delivery.connectionId,
    originPeerId: sourcePeer.id,
    originRowId: message.ts,
    kind: "post",
    rootObjectId: null,
    parentObjectId: null,
  });
  const openUntil = message.createdAt.getTime() + Duration.toMillis(SLACK_BURST_WINDOW);

  yield* ensureSlackReplica({
    objectId: object.id,
    peerId: sourcePeer.id,
    slackTs: message.ts,
    slackAnchorTs: message.ts,
    burstState: {
      anchorTs: message.ts,
      memberTs: [message.ts],
      openUntil: new Date(openUntil).toISOString(),
      title: provisionalTitle,
      acknowledged: false,
    },
  });

  return Placement.Conversation({
    objectId: object.id,
    anchorTs: message.ts,
    title: provisionalTitle,
    opened: true,
  });
});

const threadRoot = Effect.fn("connect.slack.threadRoot")(function* (
  slackPeerId: string,
  threadTs: string,
) {
  const db = yield* PrismaService;

  const parent = yield* db.connectReplica.findUnique({
    where: { peerId_slackTs: { peerId: slackPeerId, slackTs: threadTs } },
    select: {
      objectId: true,
      slackAnchorTs: true,
      object: { select: { rootObjectId: true, retractedAt: true } },
    },
  });

  return Option.map(
    Option.filter(Option.fromNullable(parent), ({ object }) => object.retractedAt === null),
    ({ objectId, slackAnchorTs, object }) => ({
      rootObjectId: object.rootObjectId ?? objectId,
      anchorTs: slackAnchorTs ?? threadTs,
    }),
  );
});

const placeThreadReply = Effect.fn("connect.slack.placeThreadReply")(function* (
  { delivery, sourcePeer }: SlackApplyContext,
  message: InboundMessage,
  threadTs: string,
) {
  const root = yield* threadRoot(sourcePeer.id, threadTs);

  if (Option.isNone(root)) return Placement.Unplaced({ reason: "thread_unmapped" });

  const { rootObjectId, anchorTs } = root.value;
  const object = yield* ensureObject({
    connectionId: delivery.connectionId,
    originPeerId: sourcePeer.id,
    originRowId: message.ts,
    kind: "reply",
    rootObjectId,
    parentObjectId: rootObjectId,
  });

  yield* ensureSlackReplica({
    objectId: object.id,
    peerId: sourcePeer.id,
    slackTs: message.ts,
    slackAnchorTs: anchorTs,
  });

  return Placement.Reply({ objectId: object.id, rootObjectId, anchorTs, joinedBurst: false });
});

const recordedPlacement = Effect.fn("connect.slack.recordedPlacement")(function* ({
  context,
  message: { ts },
  provisionalTitle,
}: PlaceMessageOptions) {
  const db = yield* PrismaService;

  const { sourcePeer } = context;
  const found = yield* db.connectObject
    .findUnique({
      where: { originPeerId_originRowId: { originPeerId: sourcePeer.id, originRowId: ts } },
      select: {
        id: true,
        kind: true,
        rootObjectId: true,
        retractedAt: true,
        replicas: {
          where: { peerId: sourcePeer.id },
          select: { slackAnchorTs: true, burstState: true },
        },
      },
    })
    .pipe(Effect.map(Option.fromNullable));

  if (Option.isNone(found)) return Option.none<Placement>();

  const object = found.value;

  if (object.retractedAt !== null) return Option.some(Placement.Unplaced({ reason: "retracted" }));

  const replica = Array.head(object.replicas);
  const anchorTs = Option.getOrElse(
    Option.flatMap(replica, ({ slackAnchorTs }) => Option.fromNullable(slackAnchorTs)),
    () => ts,
  );
  const title = Option.getOrElse(
    Option.flatMap(replica, ({ burstState }) => Option.fromNullable(burstState?.title)),
    () => provisionalTitle,
  );

  if (object.kind === "post" || object.rootObjectId === null) {
    return Option.some(
      Placement.Conversation({ objectId: object.id, anchorTs, title, opened: false }),
    );
  }

  return Option.some(
    Placement.Reply({
      objectId: object.id,
      rootObjectId: object.rootObjectId,
      anchorTs,
      joinedBurst: false,
    }),
  );
});

export const placeMessage = Effect.fn("connect.slack.placeMessage")(function* (
  options: PlaceMessageOptions,
) {
  const { context, message } = options;

  yield* lockSlackPeer(context.sourcePeer.id);

  const recorded = yield* recordedPlacement(options);

  if (Option.isSome(recorded)) return recorded.value;
  if (Option.isSome(message.threadTs)) {
    return yield* placeThreadReply(context, message, message.threadTs.value);
  }

  const joined = yield* joinBurst(context, message);

  return yield* Option.match(joined, {
    onNone: () => openConversation(options),
    onSome: Effect.succeed,
  });
});
