import { SessionContext, Schema } from "@/zero";
import { CreateCommentArgs, createCommentClientMutators } from "../client";
import { CustomMutatorDefs, Transaction } from "@rocicorp/zero";
import { isCuid } from "@paralleldrive/cuid2";

export const createCommentServerMutators = (session: SessionContext) => {
  const { comment, ...rest } = createCommentClientMutators(session);

  return {
    ...rest,
    comment: {
      ...comment,
      create: async (tx: Transaction<Schema>, { id, ...rest }: CreateCommentArgs) => {
        if (!isCuid(id)) {
          throw new Error("Invalid comment id");
        }
        await comment.create(tx, { id, ...rest });
      },
    },
  } satisfies CustomMutatorDefs;
};
