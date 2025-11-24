import { Transaction } from "@rocicorp/zero";
import type { CustomMutatorDefs } from "../effectServerHelpers";
import { createOrgClientMutators, RemoveMemberArgs, SetMemberRoleArgs } from "../client";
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
      setMemberRole: async (tx: Transaction<Schema>, { memberId, role }: SetMemberRoleArgs) => {
        await org.setMemberRole(tx, { memberId, role });

        posthog.capture({
          distinctId: session.userId,
          event: "member_role_updated",
          properties: { memberId, role },
          groups: {
            company: session.orgId,
          },
        });
      },
    },
  } satisfies CustomMutatorDefs;
};
