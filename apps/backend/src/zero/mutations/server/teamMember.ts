import { SessionContext, Schema } from "@/zero";
import { Transaction, CustomMutatorDefs } from "@rocicorp/zero";
import {
  AddTeamMemberArgs,
  RemoveTeamMemberArgs,
  UpdateTeamMemberRoleArgs,
  createTeamMemberClientMutators,
} from "../client";
import { posthog } from "@/posthog";
import { log } from "@/log";

export const createTeamMemberServerMutators = (session: SessionContext) => {
  const { teamMember, ...rest } = createTeamMemberClientMutators(session);

  return {
    ...rest,
    teamMember: {
      ...teamMember,
      add: async (tx: Transaction<Schema>, { teamSlug, memberId }: AddTeamMemberArgs) => {
        // Log the action
        log.info("Adding member to team", {
          teamSlug,
          memberId,
          addedBy: session.memberId,
          orgId: session.orgId,
        });

        // Call the client mutation
        await teamMember.add(tx, { teamSlug, memberId });

        // Get the team for analytics
        const team = await tx.query.team
          .where("slug", "=", teamSlug)
          .where("orgId", "=", session.orgId)
          .one();

        if (team) {
          // Track analytics
          posthog.capture({
            distinctId: session.userId,
            event: "team_member_added",
            properties: {
              teamSlug,
              memberId,
              teamId: team.id,
            },
            groups: {
              company: session.orgId,
              team: teamSlug,
            },
          });
        }
      },

      remove: async (tx: Transaction<Schema>, { teamSlug, memberId }: RemoveTeamMemberArgs) => {
        // Log the action
        log.info("Removing member from team", {
          teamSlug,
          memberId,
          removedBy: session.memberId,
          orgId: session.orgId,
        });

        // Call the client mutation
        await teamMember.remove(tx, { teamSlug, memberId });

        // Get the team for analytics
        const team = await tx.query.team
          .where("slug", "=", teamSlug)
          .where("orgId", "=", session.orgId)
          .one();

        if (team) {
          // Track analytics
          posthog.capture({
            distinctId: session.userId,
            event: "team_member_removed",
            properties: {
              teamSlug,
              memberId,
              teamId: team.id,
            },
            groups: {
              company: session.orgId,
              team: teamSlug,
            },
          });
        }
      },

      updateRole: async (
        tx: Transaction<Schema>,
        { teamSlug, memberId, role }: UpdateTeamMemberRoleArgs
      ) => {
        log.info("Updating team member role", {
          teamSlug,
          memberId,
          role,
          updatedBy: session.memberId,
          orgId: session.orgId,
        });

        await teamMember.updateRole(tx, { teamSlug, memberId, role });

        const team = await tx.query.team
          .where("slug", "=", teamSlug)
          .where("orgId", "=", session.orgId)
          .one();

        if (team) {
          posthog.capture({
            distinctId: session.userId,
            event: "team_member_role_updated",
            properties: {
              teamSlug,
              memberId,
              role,
              teamId: team.id,
            },
            groups: {
              company: session.orgId,
              team: teamSlug,
            },
          });
        }
      },
    },
  } satisfies CustomMutatorDefs;
};
