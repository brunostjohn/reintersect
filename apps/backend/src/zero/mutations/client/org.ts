import { SessionContext, Schema } from "@/zero";
import { Transaction, CustomMutatorDefs } from "@rocicorp/zero";

export interface RemoveMemberArgs {
  memberId: string;
}

export const createOrgClientMutators = (session: SessionContext) =>
  ({
    org: {
      removeMember: async (tx: Transaction<Schema>, { memberId }: RemoveMemberArgs) => {
        // await tx.mutate.orgMember.delete({
        //     id: memberId,
        // });
      },
    },
  }) satisfies CustomMutatorDefs;
