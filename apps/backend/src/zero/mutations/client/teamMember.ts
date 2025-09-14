import { SessionContext, Schema } from "@/zero";
import { Transaction, CustomMutatorDefs } from "@rocicorp/zero";

export interface AddTeamMemberArgs {
  teamSlug: string;
  memberId: string;
}

export interface RemoveTeamMemberArgs {
  teamSlug: string;
  memberId: string;
}

export interface UpdateTeamMemberRoleArgs {
  teamSlug: string;
  memberId: string;
  role: "Owner" | "Admin" | "Member";
}

export const createTeamMemberClientMutators = (session: SessionContext) =>
  ({
    teamMember: {
      add: async (tx: Transaction<Schema>, { teamSlug, memberId }: AddTeamMemberArgs) => {
        // First, find the team by slug and verify user is admin/owner
        const team = await tx.query.team
          .where("slug", "=", teamSlug)
          .where("orgId", "=", session.orgId)
          .whereExists("members", (q) =>
            q
              .where("memberId", "=", session.memberId)
              .where("disabled", "=", false)
              .where(({ or, cmp }) => or(cmp("role", "Owner"), cmp("role", "Admin")))
          )
          .one();

        if (!team) {
          throw new Error("Team not found or insufficient permissions");
        }

        // Check if member is already in the team
        const existingMember = await tx.query.teamMember
          .where("teamId", "=", team.id)
          .where("memberId", "=", memberId)
          .one();

        if (existingMember && !existingMember.disabled) {
          throw new Error("Member already in team");
        }

        if (existingMember && existingMember.disabled) {
          // Reactivate existing disabled member
          await tx.mutate.teamMember.update({
            id: existingMember.id,
            disabled: false,
            updatedAt: Date.now(),
          });
        } else {
          // Create new team member
          await tx.mutate.teamMember.insert({
            id: crypto.randomUUID(),
            teamId: team.id,
            memberId,
            role: "Member",
            createdAt: Date.now(),
            updatedAt: Date.now(),
            disabled: false,
            subscribed: false,
          });
        }
      },

      remove: async (tx: Transaction<Schema>, { teamSlug, memberId }: RemoveTeamMemberArgs) => {
        // First, find the team by slug and verify user is admin/owner
        const team = await tx.query.team
          .where("slug", "=", teamSlug)
          .where("orgId", "=", session.orgId)
          .whereExists("members", (q) =>
            q
              .where("memberId", "=", session.memberId)
              .where("disabled", "=", false)
              .where(({ or, cmp }) => or(cmp("role", "Owner"), cmp("role", "Admin")))
          )
          .one();

        if (!team) {
          throw new Error("Team not found or insufficient permissions");
        }

        // Find the team member
        const teamMember = await tx.query.teamMember
          .where("teamId", "=", team.id)
          .where("memberId", "=", memberId)
          .one();

        if (!teamMember) {
          throw new Error("Member not found in team");
        }

        // Soft delete by setting disabled to true
        await tx.mutate.teamMember.update({
          id: teamMember.id,
          disabled: true,
          updatedAt: Date.now(),
        });
      },

      updateRole: async (
        tx: Transaction<Schema>,
        { teamSlug, memberId, role }: UpdateTeamMemberRoleArgs
      ) => {
        const team = await tx.query.team
          .where("slug", "=", teamSlug)
          .where("orgId", "=", session.orgId)
          .whereExists("members", (q) =>
            q
              .where("memberId", "=", session.memberId)
              .where("disabled", "=", false)
              .where(({ or, cmp }) => or(cmp("role", "Owner"), cmp("role", "Admin")))
          )
          .one();

        if (!team) {
          throw new Error("Team not found or insufficient permissions");
        }

        const teamMember = await tx.query.teamMember
          .where("teamId", "=", team.id)
          .where("memberId", "=", memberId)
          .one();

        if (!teamMember) {
          throw new Error("Member not found in team");
        }

        if (teamMember.memberId === session.memberId) {
          throw new Error("Cannot change your own role");
        }

        if (role !== "Member" && role !== "Admin") {
          throw new Error("Invalid role. Only Member or Admin roles can be set");
        }

        await tx.mutate.teamMember.update({
          id: teamMember.id,
          role,
          updatedAt: Date.now(),
        });
      },
    },
  }) satisfies CustomMutatorDefs;
