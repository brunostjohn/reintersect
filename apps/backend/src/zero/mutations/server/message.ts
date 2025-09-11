import { SessionContext, Schema } from "@/zero";
import { CreateMessageArgs, createMessageClientMutators } from "../client";
import { Transaction } from "@rocicorp/zero";
import { isCuid } from "@paralleldrive/cuid2";

export const createMessageServerMutators = (session: SessionContext) => {
  const { message, ...rest } = createMessageClientMutators(session);

  return {
    ...rest,
    message: {
      ...message,
      create: async (tx: Transaction<Schema>, { content, toMemberId, id }: CreateMessageArgs) => {
        if (!isCuid(id)) {
          throw new Error("Invalid message id");
        }

        await message.create(tx, { content, toMemberId, id });
      },
    },
  };
};
