import { CreateSearchArgs, createSearchClientMutators, DeleteSearchArgs } from "../client";
import { Transaction } from "@rocicorp/zero";
import type { CustomMutatorDefs } from "../effectServerHelpers";
import { Schema } from "@/zero";
import { SessionContext } from "@/zero";
import { isCuid } from "@paralleldrive/cuid2";
import assert from "assert";

export const createSearchServerMutators = (session: SessionContext) => {
  const { searches } = createSearchClientMutators(session);

  return {
    searches: {
      ...searches,
      delete: async (tx: Transaction<Schema>, { id }: DeleteSearchArgs) => {
        await searches.delete(tx, { id });
      },
      create: async (tx: Transaction<Schema>, { query, id, ...rest }: CreateSearchArgs) => {
        assert(isCuid(id), "Invalid search id");

        await searches.create(tx, {
          query,
          id,
          ...rest,
        });
      },
    },
  } satisfies CustomMutatorDefs;
};
