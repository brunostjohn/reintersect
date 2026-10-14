import { PrismaService } from "@reintersect/database";
import { Array, Effect, HashMap, Option } from "effect";
import { deterministicConnectId } from "#connect/ids";
import { findReplica } from "#connect/replicas";

export const conversationCopyId = (objectId: string, peerId: string) =>
  deterministicConnectId(`conversation:${objectId}:${peerId}`);

export const conversationReplicaId = (objectId: string, peerId: string) =>
  deterministicConnectId(`replica:${objectId}:${peerId}`);

export const statusChangeCopyId = (changeId: string, peerId: string) =>
  deterministicConnectId(`statusChange:${changeId}:${peerId}`);

export const circleStatusCopyId = (statusId: string, peerId: string) =>
  deterministicConnectId(`circleStatus:${statusId}:${peerId}`);

export const structureCorrectionId = (deliveryId: bigint, key: string) =>
  deterministicConnectId(`correction:${deliveryId.toString()}:${key}`);

export interface CircleStatusIdOptions {
  readonly sourceStatusId: string;
  readonly sourcePeerId: string;
  readonly targetPeerId: string;
  readonly targetStatusIds: ReadonlyArray<string>;
}

export const targetCircleStatusId = ({
  sourceStatusId,
  sourcePeerId,
  targetPeerId,
  targetStatusIds,
}: CircleStatusIdOptions) =>
  Option.getOrElse(
    Array.findFirst(
      targetStatusIds,
      (statusId) => circleStatusCopyId(statusId, sourcePeerId) === sourceStatusId,
    ),
    () => circleStatusCopyId(sourceStatusId, targetPeerId),
  );

export interface MirroredRowOptions {
  readonly targetPeerId: string;
  readonly sourceRow: { readonly postId: string } | { readonly commentId: string };
}

export const mirroredRowId = Effect.fn("connect.structure.mirroredRowId")(function* ({
  targetPeerId,
  sourceRow,
}: MirroredRowOptions) {
  const db = yield* PrismaService;

  const source = yield* db.connectReplica.findFirst({
    where: sourceRow,
    select: { objectId: true },
  });
  const replica = yield* Effect.transposeMapOption(Option.fromNullable(source), ({ objectId }) =>
    findReplica({ objectId, peerId: targetPeerId }),
  ).pipe(Effect.map(Option.flatten));

  return Option.flatMap(
    Option.filter(replica, ({ state }) => state === "live"),
    ({ postId, commentId }) => Option.fromNullable("postId" in sourceRow ? postId : commentId),
  );
});

export interface MirroredMessageIdsOptions {
  readonly targetPeerId: string;
  readonly sourceIds: ReadonlyArray<string>;
}

export const mirroredMessageIds = Effect.fn("connect.structure.mirroredMessageIds")(function* ({
  targetPeerId,
  sourceIds,
}: MirroredMessageIdsOptions) {
  const db = yield* PrismaService;

  if (!Array.isNonEmptyReadonlyArray(sourceIds)) return HashMap.empty<string, string>();

  const sources = yield* db.connectReplica.findMany({
    where: { commentId: { in: Array.dedupe(sourceIds) } },
    select: {
      commentId: true,
      object: {
        select: {
          replicas: {
            where: { peerId: targetPeerId, state: "live", commentId: { not: null } },
            select: { commentId: true },
          },
        },
      },
    },
  });

  return HashMap.fromIterable(
    Array.filterMap(sources, ({ commentId, object }) =>
      Option.all([
        Option.fromNullable(commentId),
        Option.flatMap(Array.head(object.replicas), (replica) =>
          Option.fromNullable(replica.commentId),
        ),
      ]),
    ),
  );
});
