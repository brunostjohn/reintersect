import type { Prisma, TeamConnectionPeer } from "@reintersect/database/generatedClient";
import type { ApplyConnection, MirrorFollowUp } from "#connect/reintersect/types";
import { PrismaService, PrismaTransactionClientService } from "@reintersect/database";
import { CONNECT_CHAT_PEER_KINDS } from "@reintersect/effect/schema";
import { refreshRosterCount } from "@reintersect/effect/services/connect";
import { logAndIgnoreFailure, markConnectApply } from "@reintersect/effect/utils";
import { Array, Clock, Effect, HashMap, Match, Option, pipe } from "effect";
import { loadApplyConnection } from "#connect/apply";
import { retractSourcedMemories } from "#connect/chat/forgetMemories";
import { deleteReactionCopies } from "#connect/reactions/copies";
import { applyDelete } from "#connect/reintersect/retract";
import { ApplyOutcome } from "#connect/types";
import { syncCallMirrorToMeilisearch } from "#jobs/meilisearch/syncCallMirrorToMeilisearch";
import { removeCommentSubtreeArtifacts } from "#jobs/removeCommentSubtreeArtifacts";
import { deleteNotificationsByDeleteKeyForAllMembers } from "#lib/notifications/cleanup";
import { CreatePostDeleteKey } from "#notifications/utils";
import { SearchSyncScheduler } from "#services/searchSync";

const FORGET_BATCH = 25;

type ForgottenKind = "post" | "reply" | "message";

export interface ForgetChatPersonOptions {
  readonly peerId: string;
  readonly externalUserId: string;
}

interface ForgetScope {
  readonly sourcePeer: TeamConnectionPeer;
  readonly connection: ApplyConnection;
  readonly originOrgName: string;
  readonly actorId: string;
}

const authoredBy = (actorId: string, kind: ForgottenKind) =>
  Match.value(kind).pipe(
    Match.when("post", () => ({ post: { is: { authorId: actorId } } })),
    Match.when(Match.is("reply", "message"), () => ({ comment: { is: { authorId: actorId } } })),
    Match.exhaustive,
  );

const COPY_SELECT = {
  postId: true,
  commentId: true,
  peer: true,
  object: { select: { id: true, kind: true, originRowId: true, rootObjectId: true } },
} as const satisfies Prisma.ConnectReplicaSelect;

type AuthoredCopy = Prisma.ConnectReplicaGetPayload<{ select: typeof COPY_SELECT }>;

interface RetractCopyOptions {
  readonly copy: AuthoredCopy;
  readonly sourceRootId: string;
}

const cleanUpRetraction = Effect.fn("connect.chat.forget.cleanUp")(function* (
  followUp: MirrorFollowUp,
) {
  const searchSync = yield* SearchSyncScheduler;

  yield* Match.value(followUp).pipe(
    Match.tag("PostRetracted", ({ postId, callMirrorIds }) =>
      Effect.gen(function* () {
        yield* deleteNotificationsByDeleteKeyForAllMembers(CreatePostDeleteKey(postId));
        yield* searchSync.schedulePostSync(postId);
        yield* Effect.forEach(
          callMirrorIds,
          (mirrorId) => syncCallMirrorToMeilisearch({ mirrorId }),
          {
            discard: true,
          },
        );
      }),
    ),
    Match.tag("ReplyRetracted", ({ commentIds }) => removeCommentSubtreeArtifacts({ commentIds })),
    Match.orElse(() => Effect.void),
  );
});

const retractCopy = Effect.fn("connect.chat.forget.retractCopy")(function* (
  { sourcePeer, connection, originOrgName }: ForgetScope,
  { copy, sourceRootId }: RetractCopyOptions,
) {
  const db = yield* PrismaService;

  const finishedAt = new Date(yield* Clock.currentTimeMillis);
  const targetPeer = copy.peer;
  const { delivery, result } = yield* db.$transaction(
    Effect.gen(function* () {
      const tx = yield* Effect.serviceOptional(PrismaTransactionClientService).pipe(Effect.orDie);

      yield* markConnectApply;

      const created = yield* db.connectDelivery.create({
        data: {
          connectionId: connection.id,
          sourcePeerId: sourcePeer.id,
          targetPeerId: targetPeer.id,
          objectKind: copy.object.kind,
          op: "delete",
          sourceRowId: copy.object.originRowId,
          sourceRootId,
          externalEventId: `forget:${copy.object.id}`,
        },
      });
      const applied = yield* applyDelete({
        tx,
        delivery: created,
        sourcePeer,
        targetPeer,
        connection,
        originOrgName,
      });

      yield* db.connectDelivery.update({
        where: { id: created.id },
        data: {
          state: applied.outcome._tag,
          finishedAt,
          lastErrorCode: ApplyOutcome.$match(applied.outcome, {
            delivered: () => null,
            skipped: ({ reason }) => reason,
          }),
        },
        select: { id: true },
      });

      return { delivery: created, result: applied };
    }),
  );

  yield* Effect.transposeMapOption(result.followUp, (followUp) =>
    cleanUpRetraction(followUp).pipe(
      logAndIgnoreFailure({
        label: "Could not clean up after a forgotten copy",
        context: { deliveryId: delivery.id.toString() },
      }),
    ),
  );
});

const retractBatch = Effect.fn("connect.chat.forget.retractBatch")(function* (
  scope: ForgetScope,
  kind: ForgottenKind,
) {
  const db = yield* PrismaService;

  const copies = yield* db.connectReplica.findMany({
    where: {
      state: "live",
      peer: { kind: "reintersect" },
      object: { originPeerId: scope.sourcePeer.id, kind },
      ...authoredBy(scope.actorId, kind),
    },
    orderBy: { id: "asc" },
    take: FORGET_BATCH,
    select: COPY_SELECT,
  });

  if (!Array.isNonEmptyReadonlyArray(copies)) return 0;

  const roots = yield* db.connectObject.findMany({
    where: {
      id: { in: Array.filterMap(copies, ({ object }) => Option.fromNullable(object.rootObjectId)) },
    },
    select: { id: true, originRowId: true },
  });
  const rootRowIds = HashMap.fromIterable(
    Array.map(roots, ({ id, originRowId }) => [id, originRowId] as const),
  );

  yield* Effect.annotateCurrentSpan({
    "connect.forget.kind": kind,
    "connect.forget.copies": copies.length,
  });
  yield* retractSourcedMemories({
    actorId: scope.actorId,
    postIds: Array.filterMap(copies, ({ postId }) => Option.fromNullable(postId)),
    commentIds: Array.filterMap(copies, ({ commentId }) => Option.fromNullable(commentId)),
  });
  yield* Effect.forEach(
    copies,
    (copy) =>
      retractCopy(scope, {
        copy,
        sourceRootId: pipe(
          Option.fromNullable(copy.object.rootObjectId),
          Option.flatMap((rootId) => HashMap.get(rootRowIds, rootId)),
          Option.getOrElse(() => copy.object.originRowId),
        ),
      }),
    { discard: true },
  );

  return copies.length;
});

const deleteReactionBatch = Effect.fn("connect.chat.forget.reactions")(function* (actorId: string) {
  const db = yield* PrismaService;

  return yield* db.$transaction(
    Effect.gen(function* () {
      yield* markConnectApply;

      const onPosts = yield* db.teamMessageBoardPostReaction.findMany({
        where: { actorId },
        select: { id: true },
        take: FORGET_BATCH,
      });
      const onReplies = yield* db.teamMessageBoardPostCommentReaction.findMany({
        where: { actorId },
        select: { id: true },
        take: FORGET_BATCH,
      });
      const ids = Array.map([...onPosts, ...onReplies], ({ id }) => id);

      yield* deleteReactionCopies(ids).pipe(Effect.when(() => Array.isNonEmptyReadonlyArray(ids)));

      return ids.length;
    }),
  );
});

const forgetAuthoredContent = Effect.fn("connect.chat.forget.content")(function* (
  scope: ForgetScope,
) {
  const more = (count: number) => count === FORGET_BATCH;

  yield* retractBatch(scope, "message").pipe(Effect.repeat({ while: more }));
  yield* retractBatch(scope, "reply").pipe(Effect.repeat({ while: more }));
  yield* retractBatch(scope, "post").pipe(Effect.repeat({ while: more }));
  yield* deleteReactionBatch(scope.actorId).pipe(Effect.repeat({ while: (count) => count > 0 }));
});

const forgetRosterMember = Effect.fn("connect.chat.forget.roster")(function* ({
  peerId,
  externalUserId,
}: ForgetChatPersonOptions) {
  const db = yield* PrismaService;

  const forgottenAt = new Date(yield* Clock.currentTimeMillis);

  yield* db.$transaction(
    Effect.gen(function* () {
      yield* db.connectChannelMember.upsert({
        where: { peerId_externalUserId: { peerId, externalUserId } },
        create: { peerId, externalUserId, displayName: "", state: "left", forgottenAt },
        update: { forgottenAt, displayName: "", avatarUrl: null },
        select: { id: true },
      });
      yield* refreshRosterCount(peerId);
    }),
  );
});

export const forgetChatPerson = Effect.fn("connect.chat.forgetPerson")(function* ({
  peerId,
  externalUserId,
}: ForgetChatPersonOptions) {
  const db = yield* PrismaService;

  yield* Effect.annotateCurrentSpan({ "connect.peer_id": peerId });

  const peer = yield* db.teamConnectionPeer
    .findFirst({
      where: { id: peerId, kind: { in: [...CONNECT_CHAT_PEER_KINDS] } },
      include: { chatInstallation: { select: { externalWorkspaceName: true } } },
    })
    .pipe(Effect.map(Option.fromNullable));

  if (Option.isNone(peer)) {
    return yield* Effect.logInfo("Skipped forgetting a person outside a chat peer", { peerId });
  }

  const { chatInstallation, ...sourcePeer } = peer.value;
  const actor = yield* db.actor
    .findUnique({
      where: { sourcePeerId_externalUserId: { sourcePeerId: peerId, externalUserId } },
      select: { id: true },
    })
    .pipe(Effect.map(Option.fromNullable));

  yield* Effect.transposeMapOption(actor, ({ id }) =>
    Effect.flatMap(loadApplyConnection(sourcePeer.connectionId), (connection) =>
      forgetAuthoredContent({
        sourcePeer,
        connection,
        originOrgName: chatInstallation?.externalWorkspaceName ?? sourcePeer.displayName,
        actorId: id,
      }),
    ),
  );
  yield* forgetRosterMember({ peerId, externalUserId });
});
