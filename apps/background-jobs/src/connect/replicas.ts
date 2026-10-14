import type { ConnectObjectKind, ConnectReplica } from "@reintersect/database/generatedClient";
import { PrismaService } from "@reintersect/database";
import { Array, Effect, Match, Option } from "effect";
import {
  CONNECT_PARENT_PENDING_CODE,
  CONNECT_PARENT_UNAVAILABLE_CODE,
  ConnectApplyRetryableError,
  ConnectApplyRowTerminalError,
} from "#connect/types";

interface ObjectKey {
  readonly originPeerId: string;
  readonly originRowId: string;
}

export const findObject = Effect.fn("connect.findObject")(function* ({
  originPeerId,
  originRowId,
}: ObjectKey) {
  const db = yield* PrismaService;

  const object = yield* db.connectObject.findUnique({
    where: { originPeerId_originRowId: { originPeerId, originRowId } },
    select: { id: true, retractedAt: true, rootObjectId: true },
  });

  return Option.fromNullable(object);
});

export interface EnsureObjectOptions extends ObjectKey {
  readonly connectionId: string;
  readonly kind: ConnectObjectKind;
  readonly rootObjectId: string | null;
  readonly parentObjectId: string | null;
}

export const ensureObject = Effect.fn("connect.ensureObject")(function* ({
  originPeerId,
  originRowId,
  ...fields
}: EnsureObjectOptions) {
  const db = yield* PrismaService;

  return yield* db.connectObject.upsert({
    where: { originPeerId_originRowId: { originPeerId, originRowId } },
    create: { originPeerId, originRowId, ...fields },
    update: {},
    select: { id: true, retractedAt: true, rootObjectId: true },
  });
});

interface ReplicaKey {
  readonly objectId: string;
  readonly peerId: string;
}

export const findReplica = Effect.fn("connect.findReplica")(function* ({
  objectId,
  peerId,
}: ReplicaKey) {
  const db = yield* PrismaService;

  const replica = yield* db.connectReplica.findUnique({
    where: { objectId_peerId: { objectId, peerId } },
    select: { id: true, postId: true, commentId: true, contentHash: true, state: true },
  });

  return Option.fromNullable(replica);
});

export interface EnsureReplicaOptions extends ReplicaKey {
  readonly postId?: string;
  readonly commentId?: string;
  readonly contentHash?: string;
}

export const ensureReplica = Effect.fn("connect.ensureReplica")(function* ({
  objectId,
  peerId,
  ...row
}: EnsureReplicaOptions) {
  const db = yield* PrismaService;

  return yield* db.connectReplica.upsert({
    where: { objectId_peerId: { objectId, peerId } },
    create: { objectId, peerId, ...row },
    update: {},
    select: { id: true },
  });
});

export interface ChatReplicaOptions {
  readonly sourcePeerId: string;
  readonly targetPeerId: string;
  readonly originRowId: string;
}

export const chatReplica = Effect.fn("connect.chatReplica")(function* ({
  sourcePeerId,
  targetPeerId,
  originRowId,
}: ChatReplicaOptions) {
  const db = yield* PrismaService;

  const object = yield* findObject({ originPeerId: sourcePeerId, originRowId });
  const replica = yield* Effect.transposeMapOption(object, ({ id }) =>
    db.connectReplica.findUnique({
      where: { objectId_peerId: { objectId: id, peerId: targetPeerId } },
      select: {
        id: true,
        createdAt: true,
        chatMessageId: true,
        chatThreadId: true,
        chatAnchorId: true,
        contentHash: true,
        state: true,
        object: { select: { rootObjectId: true } },
      },
    }),
  );

  return Option.flatMap(replica, Option.fromNullable);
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

export interface MirroredChatMessagesOptions {
  readonly objectId: string;
  readonly rootObjectId: string | null;
  readonly targetPeerId: string;
}

export const mirroredChatMessages = Effect.fn("connect.mirroredChatMessages")(function* ({
  objectId,
  rootObjectId,
  targetPeerId,
}: MirroredChatMessagesOptions) {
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
      chatMessageId: { not: null },
      object: { originPeerId: { not: targetPeerId } },
    },
    orderBy: { createdAt: "desc" },
    select: {
      id: true,
      chatMessageId: true,
      chatThreadId: true,
      object: { select: { kind: true } },
    },
  });

  return Array.filterMap(replicas, ({ id, chatMessageId, chatThreadId, object }) =>
    Option.map(Option.fromNullable(chatMessageId), (messageId) => ({
      replicaId: id,
      kind: object.kind,
      location: { chatMessageId: messageId, chatThreadId },
    })),
  );
});

interface ParentDeliveryKey {
  readonly targetPeerId: string;
  readonly sourceRowId: string;
  readonly sourcePeerId?: string;
}

const countParentDeliveries = Effect.fn("connect.countParentDeliveries")(function* (
  key: ParentDeliveryKey,
  state: "dead" | "pending",
) {
  const db = yield* PrismaService;

  return yield* db.connectDelivery.count({
    where: { ...key, op: { in: ["insert", "backfill"] }, state },
  });
});

const failIfParentDead = Effect.fn("connect.failIfParentDead")(function* (key: ParentDeliveryKey) {
  const dead = yield* countParentDeliveries(key, "dead");

  if (dead > 0) {
    return yield* new ConnectApplyRowTerminalError({ code: CONNECT_PARENT_UNAVAILABLE_CODE });
  }
});

const failUntilParentPosted = Effect.fn("connect.failUntilParentPosted")(function* (
  key: ParentDeliveryKey,
) {
  yield* failIfParentDead(key);

  const pending = yield* countParentDeliveries(key, "pending");

  if (pending > 0) {
    return yield* new ConnectApplyRetryableError({ code: CONNECT_PARENT_PENDING_CODE });
  }
});

export interface MirroredRowOptions {
  readonly objectId: string;
  readonly targetPeerId: string;
  readonly column: "postId" | "commentId" | "chatAnchor" | "chatMessageId";
}

const originDelivery = Effect.fn("connect.originDelivery")(function* ({
  objectId,
  targetPeerId,
}: Pick<MirroredRowOptions, "objectId" | "targetPeerId">) {
  const db = yield* PrismaService;

  const origin = yield* db.connectObject.findUniqueOrThrow({
    where: { id: objectId },
    select: { originPeerId: true, originRowId: true },
  });

  return {
    targetPeerId,
    sourcePeerId: origin.originPeerId,
    sourceRowId: origin.originRowId,
  } satisfies ParentDeliveryKey;
});

const targetRowId = (
  replica: Pick<ConnectReplica, "postId" | "commentId" | "chatMessageId" | "chatAnchorId">,
  column: MirroredRowOptions["column"],
) =>
  Match.value(column).pipe(
    Match.when("postId", () => replica.postId),
    Match.when("commentId", () => replica.commentId),
    Match.when("chatAnchor", () => replica.chatAnchorId ?? replica.chatMessageId),
    Match.when("chatMessageId", () => replica.chatMessageId),
    Match.exhaustive,
    Option.fromNullable,
  );

export const mirroredRow = Effect.fn("connect.mirroredRow")(function* ({
  objectId,
  targetPeerId,
  column,
}: MirroredRowOptions) {
  const db = yield* PrismaService;

  const replica = yield* db.connectReplica
    .findUnique({
      where: { objectId_peerId: { objectId, peerId: targetPeerId } },
      select: {
        id: true,
        state: true,
        postId: true,
        commentId: true,
        chatMessageId: true,
        chatAnchorId: true,
      },
    })
    .pipe(Effect.map(Option.fromNullable));

  if (Option.isNone(replica)) {
    const parent = yield* originDelivery({ objectId, targetPeerId });

    yield* failIfParentDead(parent);

    return Option.none<string>();
  }

  const { id, state } = replica.value;
  const rowId = targetRowId(replica.value, column);

  if (state !== "live") return Option.none<string>();
  if (Option.isSome(rowId)) return rowId;

  if (column === "chatAnchor" || column === "chatMessageId") {
    const parent = yield* originDelivery({ objectId, targetPeerId });

    yield* failUntilParentPosted(parent);

    return Option.none<string>();
  }

  yield* db.connectReplica.updateMany({
    where: { id, state: "live" },
    data: { state: "removedLocally" },
  });

  return Option.none<string>();
});

export interface MapToTargetOptions {
  readonly sourceRow: { readonly postId: string } | { readonly commentId: string };
  readonly targetPeerId: string;
  readonly column: MirroredRowOptions["column"];
}

export const mapToTarget = Effect.fn("connect.mapToTarget")(function* ({
  sourceRow,
  targetPeerId,
  column,
}: MapToTargetOptions) {
  const db = yield* PrismaService;

  const sourceRowId = "postId" in sourceRow ? sourceRow.postId : sourceRow.commentId;
  const source = yield* db.connectReplica
    .findFirst({ where: sourceRow, select: { objectId: true } })
    .pipe(Effect.map(Option.fromNullable));
  const rowId = yield* Option.match(source, {
    onNone: () =>
      failIfParentDead({ targetPeerId, sourceRowId }).pipe(Effect.as(Option.none<string>())),
    onSome: ({ objectId }) => mirroredRow({ objectId, targetPeerId, column }),
  });

  return Option.all({ objectId: Option.map(source, ({ objectId }) => objectId), rowId });
});
