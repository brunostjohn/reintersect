import { SessionContext } from "@/zero";
import { CreateReactionArgs, createReactionClientMutators } from "../client";
import { Transaction } from "@rocicorp/zero";
import { Schema } from "@/zeroSchema";
import { isCuid } from "@paralleldrive/cuid2";

export const createReactionServerMutators = (session: SessionContext) => {
  const { postReaction, ...rest } = createReactionClientMutators(session);

  return {
    ...rest,
    postReaction: {
      ...postReaction,
      create: async (tx: Transaction<Schema>, { emoji, postId, id }: CreateReactionArgs) => {
        if (!isCuid(id)) {
          throw new Error("Invalid reaction id");
        }

        await postReaction.create(tx, { emoji, postId, id });
      },
    },
  };
};
