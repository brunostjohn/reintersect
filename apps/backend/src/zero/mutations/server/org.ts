import { CustomMutatorDefs, Transaction } from "@rocicorp/zero";
import { createOrgClientMutators, RemoveMemberArgs } from "../client";
import { SessionContext, Schema } from "@/zero";

export const createOrgServerMutators = (session: SessionContext) => {
  const { org, ...rest } = createOrgClientMutators(session);

  return {
    ...rest,
    org: {
      ...org,
      removeMember: async (tx: Transaction<Schema>, { memberId }: RemoveMemberArgs) => {
        await org.removeMember(tx, { memberId });
      },
    },
  } satisfies CustomMutatorDefs;
};
