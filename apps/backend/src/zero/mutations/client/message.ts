import { SessionContext, Schema } from "@/zero";
import { ReadonlyJSONValue, Transaction } from "@rocicorp/zero";
import type { CustomMutatorDefs } from "../effectHelpers";

export interface CreateMessageArgs {
  content: ReadonlyJSONValue;
  toMemberId: string;
  id: string;
}

export const createMessageClientMutators = (session: SessionContext) =>
  ({
    message: {
      create: async (tx: Transaction<Schema>, { content, toMemberId, id }: CreateMessageArgs) => {
        await tx.mutate.memberChatMessage.insert({
          id,
          content,
          toMemberId,
          createdAt: Date.now(),
          updatedAt: Date.now(),
          fromMemberId: session.memberId,
        });
      },
    },
  }) satisfies CustomMutatorDefs;
