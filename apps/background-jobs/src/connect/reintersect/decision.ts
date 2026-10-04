import type { ConnectDelivery, TeamConnectionPeer } from "@reintersect/database/generatedClient";
import type { ApplyConnection, ApplyContext, MirrorResult } from "#connect/reintersect/types";
import { Effect, Either, Option } from "effect";
import { CircleTimelineWriter } from "#circleTimeline/writer";
import {
  captureDecisionCardPosted,
  loadDecisionCard,
  renderDecisionReplyDocument,
} from "#connect/decisionCard";
import { mirrorEventId, skipped } from "#connect/reintersect/mirror";
import {
  ensureObject,
  ensureReplica,
  findObject,
  findReplica,
  mapToTarget,
} from "#connect/replicas";
import { ensureConnectionSystemActor } from "#connect/systemActor";
import { contentHash } from "#connect/transform";
import { ApplyOutcome, CONNECT_PARENT_NOT_SHARED_CODE } from "#connect/types";
import { SEARCH_SYNC_JOB_OPTIONS, searchSyncDeduplication } from "#exports/searchSync";
import { BackgroundJobs } from "#exports/services/backgroundJobs";

export const applyDecisionToReintersect = Effect.fn("connect.applyDecisionToReintersect")(
  function* (context: ApplyContext) {
    const writer = yield* CircleTimelineWriter;

    const { delivery, sourcePeer, targetPeer, tx } = context;
    const card = yield* loadDecisionCard({
      decisionId: delivery.sourceRowId,
      postId: delivery.sourceRootId,
    });

    if (Either.isLeft(card)) return skipped(card.left);

    const conversation = yield* mapToTarget({
      sourceRow: { postId: delivery.sourceRootId },
      targetPeerId: targetPeer.id,
      column: "postId",
    });

    if (Option.isNone(conversation)) return skipped(CONNECT_PARENT_NOT_SHARED_CODE);

    const { objectId: conversationObjectId, rowId: postId } = conversation.value;
    const object = yield* ensureObject({
      connectionId: delivery.connectionId,
      originPeerId: sourcePeer.id,
      originRowId: delivery.sourceRowId,
      kind: "decision",
      rootObjectId: conversationObjectId,
      parentObjectId: conversationObjectId,
    });
    const existing = yield* findReplica({ objectId: object.id, peerId: targetPeer.id });

    if (Option.isSome(existing)) return skipped("already_applied");

    const author = yield* ensureConnectionSystemActor({
      tx,
      peer: sourcePeer,
      originOrgName: context.originOrgName,
    });
    const content = yield* renderDecisionReplyDocument(card.right);
    const created = yield* writer.appendReply({
      tx,
      postId,
      authorActorId: author.id,
      content,
      createdAt: card.right.resolvedAt,
      eventId: mirrorEventId(context, card.right.resolvedAt),
    });

    yield* ensureReplica({
      objectId: object.id,
      peerId: targetPeer.id,
      commentId: created.commentId,
      contentHash: contentHash(content),
    });

    return { outcome: ApplyOutcome.delivered(), followUp: Option.none() } satisfies MirrorResult;
  },
);

export interface DecisionCardFollowUpOptions {
  readonly delivery: ConnectDelivery;
  readonly connection: ApplyConnection;
  readonly targetPeer: TeamConnectionPeer;
}

export const decisionCardFollowUp = Effect.fn("connect.decisionCardFollowUp")(function* ({
  delivery,
  connection,
  targetPeer,
}: DecisionCardFollowUpOptions) {
  const schedule = yield* BackgroundJobs;

  const object = yield* findObject({
    originPeerId: delivery.sourcePeerId,
    originRowId: delivery.sourceRowId,
  });
  const replica = yield* Effect.transposeMapOption(object, ({ id }) =>
    findReplica({ objectId: id, peerId: targetPeer.id }),
  ).pipe(Effect.map(Option.flatten));
  const commentId = Option.flatMap(replica, (row) => Option.fromNullable(row.commentId));

  yield* Effect.transposeMapOption(commentId, (id) =>
    schedule("sync-comment-to-meilisearch", {
      payload: { commentId: id },
      ...SEARCH_SYNC_JOB_OPTIONS,
      deduplication: searchSyncDeduplication(`comment:${id}`),
    }).pipe(
      Effect.catchTags({
        AddJobError: (cause) =>
          Effect.logWarning("Failed to schedule the decision card search sync", { cause }),
        GetQueueError: (cause) =>
          Effect.logWarning("Failed to schedule the decision card search sync", { cause }),
      }),
    ),
  );
  yield* captureDecisionCardPosted({
    connection,
    peerKind: targetPeer.kind,
    decisionId: delivery.sourceRowId,
    targetPeerId: targetPeer.id,
  });
});
