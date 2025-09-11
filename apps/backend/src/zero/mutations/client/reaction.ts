import { SessionContext } from "@/zero";
import { Transaction } from "@rocicorp/zero";
import { Schema } from "@/zeroSchema";

export interface CreateReactionArgs {
  emoji: string;
  postId: string;
  id: string;
}

export interface DeleteReactionArgs {
  emoji: string;
  postId: string;
}

export const createReactionClientMutators = (session: SessionContext) => ({
  postReaction: {
    create: async (tx: Transaction<Schema>, { emoji, postId, id }: CreateReactionArgs) => {
      const reaction = await tx.query.teamMessageBoardPostReaction
        .where("postId", "=", postId)
        .where("emoji", "=", emoji)
        .where("createdByMemberId", "=", session.memberId)
        .one();

      if (reaction) {
        throw new Error("Reaction already exists");
      }

      await tx.mutate.teamMessageBoardPostReaction.insert({
        id,
        createdAt: Date.now(),
        updatedAt: Date.now(),
        createdByMemberId: session.memberId,
        postId,
        emoji,
      });
    },
    delete: async (tx: Transaction<Schema>, { emoji, postId }: DeleteReactionArgs) => {
      const reaction = await tx.query.teamMessageBoardPostReaction
        .where("postId", "=", postId)
        .where("emoji", "=", emoji)
        .where("createdByMemberId", "=", session.memberId)
        .one();

      if (!reaction) {
        throw new Error("Reaction not found");
      }

      if (reaction.createdByMemberId !== session.memberId) {
        throw new Error("You are not allowed to delete this reaction");
      }

      await tx.mutate.teamMessageBoardPostReaction.delete({
        id: reaction.id,
      });
    },
  },
});
