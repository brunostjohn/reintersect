import { SessionContext, Schema } from "@/zero";
import { Transaction } from "@rocicorp/zero";
import { CustomMutatorDefs } from "@rocicorp/zero";

export interface CreateSearchArgs {
  id: string;
  query: string;
}

export interface DeleteSearchArgs {
  id: string;
}

export const createSearchClientMutators = (session: SessionContext) =>
  ({
    searches: {
      create: async (tx: Transaction<Schema>, { query, id }: CreateSearchArgs) => {
        await tx.mutate.searchQuery.insert({
          id,
          query,
          memberId: session.memberId,
          createdAt: Date.now(),
          updatedAt: Date.now(),
        });
      },
      delete: async (tx: Transaction<Schema>, { id }: DeleteSearchArgs) => {
        const search = await tx.query.searchQuery
          .where("id", "=", id)
          .where("memberId", "=", session.memberId)
          .one();
        if (!search) {
          throw new Error("Search not found");
        }

        await tx.mutate.searchQuery.delete({ id });
      },
    },
  }) satisfies CustomMutatorDefs;
