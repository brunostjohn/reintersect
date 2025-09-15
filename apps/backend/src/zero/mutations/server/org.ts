import { CustomMutatorDefs, Transaction } from "@rocicorp/zero";
import { createOrgClientMutators, RemoveMemberArgs } from "../client";
import { SessionContext, Schema } from "@/zero";
import { posthog } from "@/posthog";

export const createOrgServerMutators = (session: SessionContext) => {
  const { org, ...rest } = createOrgClientMutators(session);

  return {
    ...rest,
    org: {
      ...org,
      removeMember: async (tx: Transaction<Schema>, { memberId }: RemoveMemberArgs) => {
        await org.removeMember(tx, { memberId });

        posthog.capture({
          distinctId: session.userId,
          event: "member_deleted",
          properties: {
            deletedMemberId: memberId,
          },
          groups: {
            company: session.orgId,
          },
        });
      },
    },
  } satisfies CustomMutatorDefs;
};
