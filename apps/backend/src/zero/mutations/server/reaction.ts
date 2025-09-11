import { SessionContext } from "@/zero";
import {
  CreateCommentReactionArgs,
  CreateMessageReactionArgs,
  CreatePostReactionArgs,
  createReactionClientMutators,
} from "../client";
import { Transaction } from "@rocicorp/zero";
import { Schema } from "@/zeroSchema";
import { isCuid } from "@paralleldrive/cuid2";

export const createReactionServerMutators = (session: SessionContext) => {
  const { postReaction, commentReaction, messageReaction, ...rest } =
    createReactionClientMutators(session);

  return {
    ...rest,
    postReaction: {
      ...postReaction,
      create: async (tx: Transaction<Schema>, { emoji, postId, id }: CreatePostReactionArgs) => {
        if (!isCuid(id)) {
          throw new Error("Invalid reaction id");
        }

        await postReaction.create(tx, { emoji, postId, id });
      },
    },
    commentReaction: {
      ...commentReaction,
      create: async (
        tx: Transaction<Schema>,
        { emoji, commentId, id }: CreateCommentReactionArgs
      ) => {
        if (!isCuid(id)) {
          throw new Error("Invalid reaction id");
        }

        await commentReaction.create(tx, { emoji, commentId, id });
      },
    },
    messageReaction: {
      ...messageReaction,
      create: async (
        tx: Transaction<Schema>,
        { emoji, messageId, id }: CreateMessageReactionArgs
      ) => {
        if (!isCuid(id)) {
          throw new Error("Invalid reaction id");
        }

        await messageReaction.create(tx, { emoji, messageId, id });
      },
    },
  };
};
