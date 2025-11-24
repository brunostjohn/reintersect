import { SessionContext, Schema } from "@/zero";
import { Transaction } from "@rocicorp/zero";
import type { CustomMutatorDefs } from "../effectHelpers";

export interface AddTeamMemberArgs {
  teamSlug: string;
  memberId: string;
  id: string;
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

export interface SubscribeTeamMemberArgs {
  teamSlug: string;
  memberId: string;
}

export interface UnsubscribeTeamMemberArgs {
  teamSlug: string;
  memberId: string;
}

export const createTeamMemberClientMutators = (session: SessionContext) =>
  ({
    teamMember: {
      add: async (tx: Transaction<Schema>, { teamSlug, memberId, id }: AddTeamMemberArgs) => {
        const team = await tx.query.team
          .where("slug", "=", teamSlug)
          .where("orgId", "=", session.orgId)
          .whereExists("teamMembers", (q) =>
            q
              .where("memberId", "=", session.memberId)
              .where("disabled", "=", false)
              .where(({ or, cmp }) => or(cmp("role", "Owner"), cmp("role", "Admin")))
          )
          .one()
          .run();

        if (!team) {
          throw new Error("Team not found or insufficient permissions");
        }

        const existingMember = await tx.query.teamMember
          .where("teamId", "=", team.id)
          .where("memberId", "=", memberId)
          .one()
          .run();

        if (existingMember && !existingMember.disabled) {
          throw new Error("Member already in team");
        }

        if (existingMember && existingMember.disabled) {
          await tx.mutate.teamMember.update({
            id: existingMember.id,
            disabled: false,
            updatedAt: Date.now(),
          });
        } else {
          await tx.mutate.teamMember.insert({
            id,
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
        const team = await tx.query.team
          .where("slug", "=", teamSlug)
          .where("orgId", "=", session.orgId)
          .whereExists("teamMembers", (q) =>
            q
              .where("memberId", "=", session.memberId)
              .where("disabled", "=", false)
              .where(({ or, cmp }) => or(cmp("role", "Owner"), cmp("role", "Admin")))
          )
          .one()
          .run();

        if (!team) {
          throw new Error("Team not found or insufficient permissions");
        }

        const teamMember = await tx.query.teamMember
          .where("teamId", "=", team.id)
          .where("memberId", "=", memberId)
          .one()
          .run();

        if (!teamMember) {
          throw new Error("Member not found in team");
        }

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
          .whereExists("teamMembers", (q) =>
            q
              .where("memberId", "=", session.memberId)
              .where("disabled", "=", false)
              .where(({ or, cmp }) => or(cmp("role", "Owner"), cmp("role", "Admin")))
          )
          .one()
          .run();

        if (!team) {
          throw new Error("Team not found or insufficient permissions");
        }

        const teamMember = await tx.query.teamMember
          .where("teamId", "=", team.id)
          .where("memberId", "=", memberId)
          .one()
          .run();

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

      subscribe: async (
        tx: Transaction<Schema>,
        { teamSlug, memberId }: SubscribeTeamMemberArgs
      ) => {
        const teamMember = await tx.query.teamMember
          .where("memberId", "=", memberId)
          .where("disabled", "=", false)
          .whereExists("team", (q) =>
            q.where("slug", "=", teamSlug).where("orgId", "=", session.orgId)
          )
          .whereExists("member", (q) =>
            q
              .where("id", "=", session.memberId)
              .where("deactivated", "=", false)
              .whereExists("user", (q) =>
                q.where("firstName", "!=", "null").where("lastName", "!=", "null")
              )
          )
          .one()
          .run();

        if (!teamMember) {
          throw new Error("Team not found");
        }

        await tx.mutate.teamMember.update({
          id: teamMember.id,
          subscribed: true,
          updatedAt: Date.now(),
        });
      },

      unsubscribe: async (
        tx: Transaction<Schema>,
        { teamSlug, memberId }: UnsubscribeTeamMemberArgs
      ) => {
        const teamMember = await tx.query.teamMember
          .where("memberId", "=", memberId)
          .where("disabled", "=", false)
          .whereExists("team", (q) =>
            q.where("slug", "=", teamSlug).where("orgId", "=", session.orgId)
          )
          .whereExists("member", (q) =>
            q
              .where("id", "=", session.memberId)
              .where("deactivated", "=", false)
              .whereExists("user", (q) =>
                q.where("firstName", "!=", "null").where("lastName", "!=", "null")
              )
          )
          .one()
          .run();

        if (!teamMember) {
          throw new Error("Team not found");
        }

        await tx.mutate.teamMember.update({
          id: teamMember.id,
          subscribed: false,
          updatedAt: Date.now(),
        });
      },
    },
  }) satisfies CustomMutatorDefs;
