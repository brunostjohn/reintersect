import { SessionContext, Schema } from "@/zero";
import { Transaction } from "@rocicorp/zero";
import type { CustomMutatorDefs } from "../effectHelpers";

export interface CreateSearchArgs {
  id: string;
  query: string;
  postId?: string;
  circleId?: string;
  memberId?: string;
  type: string;
}

export interface DeleteSearchArgs {
  id: string;
}

export const createSearchClientMutators = (session: SessionContext) =>
  ({
    searches: {
      create: async (
        tx: Transaction<Schema>,
        { query, id, postId, circleId, memberId, type }: CreateSearchArgs
      ) => {
        await tx.mutate.searchQuery.insert({
          id,
          query,
          memberId: session.memberId,
          selectedPostId: postId,
          selectedCircleId: circleId,
          selectedMemberId: memberId,
          type,
          createdAt: Date.now(),
          updatedAt: Date.now(),
        });
      },
      delete: async (tx: Transaction<Schema>, { id }: DeleteSearchArgs) => {
        const search = await tx.query.searchQuery
          .where("id", "=", id)
          .where("memberId", "=", session.memberId)
          .one()
          .run();
        if (!search) {
          throw new Error("Search not found");
        }

        await tx.mutate.searchQuery.delete({ id });
      },
    },
  }) satisfies CustomMutatorDefs;
