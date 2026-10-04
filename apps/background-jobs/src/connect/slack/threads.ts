import type { SlackThread } from "#connect/slack/types";
import { PrismaService } from "@reintersect/database";
import { Array, Effect, Option } from "effect";
import { findObject, mapToTarget } from "#connect/replicas";

export interface SlackReplicaOptions {
  readonly sourcePeerId: string;
  readonly targetPeerId: string;
  readonly originRowId: string;
}

export const slackReplica = Effect.fn("connect.slack.replica")(function* ({
  sourcePeerId,
  targetPeerId,
  originRowId,
}: SlackReplicaOptions) {
  const db = yield* PrismaService;

  const object = yield* findObject({ originPeerId: sourcePeerId, originRowId });
  const replica = yield* Effect.transposeMapOption(object, ({ id }) =>
    db.connectReplica.findUnique({
      where: { objectId_peerId: { objectId: id, peerId: targetPeerId } },
      select: { id: true, slackTs: true, contentHash: true, state: true },
    }),
  );

  return Option.flatMap(replica, Option.fromNullable);
});

export interface SlackThreadOptions {
  readonly targetPeerId: string;
  readonly rootPostId: string;
  readonly repliesToId: string | null;
}

export const slackThread = Effect.fn("connect.slack.thread")(function* ({
  targetPeerId,
  rootPostId,
  repliesToId,
}: SlackThreadOptions) {
  const db = yield* PrismaService;

  const root = yield* mapToTarget({
    sourceRow: { postId: rootPostId },
    targetPeerId,
    column: "slackAnchor",
  });

  if (Option.isNone(root)) return Option.none<SlackThread>();

  const parent = yield* Effect.transposeMapOption(Option.fromNullable(repliesToId), (commentId) =>
    mapToTarget({ sourceRow: { commentId }, targetPeerId, column: "slackAnchor" }),
  );

  if (Option.exists(parent, Option.isNone)) return Option.none<SlackThread>();

  const { objectId: rootObjectId, rowId: anchorTs } = root.value;
  const earlierReplies = yield* db.connectReplica.count({
    where: {
      peerId: targetPeerId,
      slackTs: { not: null },
      object: { rootObjectId, kind: "reply", originPeerId: { not: targetPeerId } },
    },
  });

  return Option.some<SlackThread>({
    rootObjectId,
    parentObjectId: Option.match(Option.flatten(parent), {
      onNone: () => rootObjectId,
      onSome: ({ objectId }) => objectId,
    }),
    anchorTs,
    broadcast: earlierReplies === 0,
  });
});

interface ThreadObject {
  readonly id: string;
  readonly parentObjectId: string | null;
}

const descendantsOf = (
  objects: ReadonlyArray<ThreadObject>,
  parentId: string,
): ReadonlyArray<string> =>
  Array.flatMap(
    Array.filter(objects, (object) => object.parentObjectId === parentId),
    (object: ThreadObject): ReadonlyArray<string> =>
      Array.prepend(descendantsOf(objects, object.id), object.id),
  );

export interface MirroredMessagesOptions {
  readonly objectId: string;
  readonly rootObjectId: string | null;
  readonly targetPeerId: string;
}

export const mirroredMessages = Effect.fn("connect.slack.mirroredMessages")(function* ({
  objectId,
  rootObjectId,
  targetPeerId,
}: MirroredMessagesOptions) {
  const db = yield* PrismaService;

  const thread = yield* db.connectObject.findMany({
    where: { rootObjectId: rootObjectId ?? objectId },
    select: { id: true, parentObjectId: true },
  });
  const replicas = yield* db.connectReplica.findMany({
    where: {
      objectId: { in: [objectId, ...descendantsOf(thread, objectId)] },
      peerId: targetPeerId,
      state: "live",
      slackTs: { not: null },
      object: { originPeerId: { not: targetPeerId } },
    },
    orderBy: { createdAt: "desc" },
    select: { id: true, slackTs: true },
  });

  return Array.filterMap(replicas, ({ id, slackTs }) =>
    Option.map(Option.fromNullable(slackTs), (ts) => ({ replicaId: id, ts })),
  );
});
