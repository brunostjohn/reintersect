import type {
  ReactionCopy,
  ReactionCopyIdOptions,
  ReactionCopyIdsOptions,
  SlackReactionKeyOptions,
} from "#connect/reactions/types";
import { PrismaService } from "@reintersect/database";
import { Prisma } from "@reintersect/database/generatedClient";
import { Array, Effect, Option, pipe } from "effect";
import { deterministicConnectId } from "#connect/ids";
import { ReactionItem } from "#connect/reactions/types";
import { deliveredWithoutFollowUp, skipped } from "#connect/reintersect/mirror";

export const reactionCopyId = ({ originKey, targetPeerId }: ReactionCopyIdOptions) =>
  deterministicConnectId(`connect-reaction:${originKey}:${targetPeerId}`);

export const reactionCopyIds = ({
  originKey,
  targetPeerId,
  sourcePeerId,
  hostPeerId,
}: ReactionCopyIdsOptions) => {
  const relayedFromHost = pipe(
    Option.fromNullable(hostPeerId),
    Option.filter((hostId) => hostId !== sourcePeerId && hostId !== targetPeerId),
    Option.map((hostId) =>
      reactionCopyId({
        originKey: reactionCopyId({ originKey, targetPeerId: hostId }),
        targetPeerId,
      }),
    ),
  );

  return Array.prepend(
    Option.toArray(relayedFromHost),
    reactionCopyId({ originKey, targetPeerId }),
  );
};

export const slackReactionKey = ({ sourcePeerId, ts, user, reaction }: SlackReactionKeyOptions) =>
  `slack:${sourcePeerId}:${ts}:${user}:${reaction}`;

export const insertReactionCopy = Effect.fn("connect.reactions.insertCopy")(function* ({
  id,
  item,
  actorId,
  emoji,
  anchor,
  createdAt,
}: ReactionCopy) {
  const db = yield* PrismaService;

  const row = {
    id,
    actorId,
    emoji,
    anchor: anchor ?? Prisma.DbNull,
    createdAt,
    updatedAt: createdAt,
  };
  const { count } = yield* ReactionItem.$match(item, {
    Post: ({ postId }) =>
      db.teamMessageBoardPostReaction.createMany({
        data: [{ ...row, postId }],
        skipDuplicates: true,
      }),
    Reply: ({ commentId }) =>
      db.teamMessageBoardPostCommentReaction.createMany({
        data: [{ ...row, commentId }],
        skipDuplicates: true,
      }),
  });

  return count > 0 ? deliveredWithoutFollowUp : skipped("already_applied");
});

export const deleteReactionCopies = Effect.fn("connect.reactions.deleteCopies")(function* (
  ids: ReadonlyArray<string>,
) {
  const db = yield* PrismaService;

  const where = { id: { in: [...ids] } };
  const onPosts = yield* db.teamMessageBoardPostReaction.deleteMany({ where });
  const onReplies = yield* db.teamMessageBoardPostCommentReaction.deleteMany({ where });

  return onPosts.count + onReplies.count > 0 ? deliveredWithoutFollowUp : skipped("not_mirrored");
});
