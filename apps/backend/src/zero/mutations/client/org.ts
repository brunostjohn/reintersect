import { SessionContext, Schema } from "@/zero";
import { Transaction } from "@rocicorp/zero";
import type { CustomMutatorDefs } from "../effectHelpers";

export interface RemoveMemberArgs {
  memberId: string;
}

export interface SetMemberRoleArgs {
  memberId: string;
  role: "admin" | "member";
}

export interface UpdateOrgArgs {
  name: string;
}

export const createOrgClientMutators = (session: SessionContext) =>
  ({
    org: {
      update: async (tx: Transaction<Schema>, { name }: UpdateOrgArgs) => {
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
          )
          .one()
          .run();

        if (!org) {
          throw new Error("Organization not found");
        }

        await tx.mutate.organization.update({
          id: session.orgId,
          name,
          updatedAt: Date.now(),
        });
      },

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
          .one()
          .run();

        if (!org) {
          throw new Error("Organization not found");
        }

        if (memberId === session.memberId) {
          throw new Error("Cannot remove yourself");
        }

        await tx.mutate.member.update({
          id: memberId,
          deactivated: true,
        });
      },
      setMemberRole: async (tx: Transaction<Schema>, { memberId, role }: SetMemberRoleArgs) => {
        if (role !== "admin" && role !== "member") {
          throw new Error("Invalid role");
        }

        if (memberId === session.memberId) {
          throw new Error("Cannot change your own role");
        }

        const org = await tx.query.organization
          .where("id", "=", session.orgId)
          .whereExists("members", (q) =>
            q
              .where("id", "=", session.memberId)
              .where("deactivated", "=", false)
              .where(({ or, cmp }) => or(cmp("role", "owner"), cmp("role", "admin")))
          )
          .one()
          .run();

        if (!org) {
          throw new Error("Organization not found");
        }

        const member = await tx.query.member
          .where("id", "=", memberId)
          .where("organizationId", "=", session.orgId)
          .where("deactivated", "=", false)
          .whereExists("user", (q) =>
            q.where("firstName", "!=", "null").where("lastName", "!=", "null")
          )
          .one()
          .run();

        if (!member) {
          throw new Error("Member not found");
        }

        await tx.mutate.member.update({
          id: memberId,
          role,
        });
      },
    },
  }) satisfies CustomMutatorDefs;
