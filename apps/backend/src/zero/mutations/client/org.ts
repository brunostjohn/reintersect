import { SessionContext, Schema } from "@/zero";
import { Transaction, CustomMutatorDefs } from "@rocicorp/zero";

export interface RemoveMemberArgs {
  memberId: string;
}

export const createOrgClientMutators = (session: SessionContext) =>
  ({
    org: {
      removeMember: async (tx: Transaction<Schema>, { memberId }: RemoveMemberArgs) => {
        const org = await tx.query.organization
          .where("id", "=", session.orgId)
          .whereExists("members", (q) =>
            q
              .where("id", "=", session.memberId)
              .where("deactivated", "=", false)
              .where(({ or, cmp }) => or(cmp("role", "owner"), cmp("role", "admin")))
              .whereExists("user", (q) =>
                q.where("firstName", "!=", "null").where("lastName", "!=", "null")
              )
              .where("id", "!=", memberId)
          )
          .whereExists("members", (q) =>
            q
              .where("id", "=", memberId)
              .where("deactivated", "=", false)
              .whereExists("user", (q) =>
                q.where("firstName", "!=", "null").where("lastName", "!=", "null")
              )
          )
          .one();

        if (!org) {
          throw new Error("Organization not found");
        }

        await tx.mutate.member.update({
          id: memberId,
          deactivated: true,
        });
      },
    },
  }) satisfies CustomMutatorDefs;
