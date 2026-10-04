import type { ApplyContext } from "#connect/reintersect/types";
import { Effect, Option } from "effect";
import {
  deleteReactionCopies,
  insertReactionCopy,
  reactionCopyId,
  reactionCopyIds,
} from "#connect/reactions/copies";
import { registeredReactionItem, registerReaction } from "#connect/reactions/objects";
import { loadSourceReaction, reactionDecision } from "#connect/reactions/source";
import { ReactionItem } from "#connect/reactions/types";
import { mirrorAuthor, skipped } from "#connect/reintersect/mirror";
import { mapToTarget } from "#connect/replicas";
import { CONNECT_PARENT_NOT_SHARED_CODE } from "#connect/types";

const reactedRow = (item: ReactionItem) =>
  ReactionItem.$match(item, {
    Post: ({ postId }) => ({ sourceRow: { postId }, column: "postId" as const }),
    Reply: ({ commentId }) => ({ sourceRow: { commentId }, column: "commentId" as const }),
  });

const onTargetRow = (item: ReactionItem, rowId: string) =>
  ReactionItem.$match(item, {
    Post: () => ReactionItem.Post({ postId: rowId }),
    Reply: () => ReactionItem.Reply({ commentId: rowId }),
  });

const applyReactionInsert = Effect.fn("connect.reactions.reintersect.insert")(function* (
  context: ApplyContext,
) {
  const { delivery, sourcePeer, targetPeer } = context;
  const source = yield* loadSourceReaction(delivery.sourceRowId);

  if (Option.isNone(source)) return skipped("source_missing");

  const reaction = source.value;
  const decision = reactionDecision({ reaction, op: delivery.op, targetPeerId: targetPeer.id });

  if (decision._tag === "skip") return skipped(decision.reason);

  const target = yield* mapToTarget({ ...reactedRow(reaction.item), targetPeerId: targetPeer.id });

  if (Option.isNone(target)) return skipped(CONNECT_PARENT_NOT_SHARED_CODE);

  const relayed = decision.reactor.kind === "external";

  yield* registerReaction({
    connectionId: delivery.connectionId,
    originPeerId: sourcePeer.id,
    reactionId: reaction.id,
    itemObjectId: target.value.objectId,
  }).pipe(Effect.when(() => !relayed));

  const author = yield* mirrorAuthor(context, decision.reactor);

  return yield* insertReactionCopy({
    id: reactionCopyId({ originKey: reaction.id, targetPeerId: targetPeer.id }),
    item: onTargetRow(reaction.item, target.value.rowId),
    actorId: author.id,
    emoji: reaction.emoji,
    anchor: reaction.anchor,
    createdAt: reaction.createdAt,
  });
});

const applyReactionDelete = Effect.fn("connect.reactions.reintersect.delete")(function* ({
  delivery,
  sourcePeer,
  targetPeer,
  connection,
}: ApplyContext) {
  const item = yield* registeredReactionItem({
    originPeerId: sourcePeer.id,
    reactionId: delivery.sourceRowId,
  });

  if (Option.isNone(item)) return skipped("not_mirrored");

  return yield* deleteReactionCopies(
    reactionCopyIds({
      originKey: delivery.sourceRowId,
      targetPeerId: targetPeer.id,
      sourcePeerId: sourcePeer.id,
      hostPeerId: connection.hostPeerId,
    }),
  );
});

export const applyReactionToReintersect = (context: ApplyContext) =>
  Effect.if(context.delivery.op === "delete", {
    onTrue: () => applyReactionDelete(context),
    onFalse: () => applyReactionInsert(context),
  });
