import { SessionContext, Schema } from "@/zero";
import { Transaction } from "@rocicorp/zero";
import type { CustomMutatorDefs } from "../effectServerHelpers";
import {
  AddTeamMemberArgs,
  RemoveTeamMemberArgs,
  UpdateTeamMemberRoleArgs,
  createTeamMemberClientMutators,
} from "../client";
import { posthog } from "@/posthog";
import { log } from "@/log";
import { isCuid } from "@paralleldrive/cuid2";

export const createTeamMemberServerMutators = (session: SessionContext) => {
  const { teamMember, ...rest } = createTeamMemberClientMutators(session);

  return {
    ...rest,
    teamMember: {
      ...teamMember,
      add: async (tx: Transaction<Schema>, { teamSlug, memberId, id }: AddTeamMemberArgs) => {
        log.info(
          {
            teamSlug,
            memberId,
            addedBy: session.memberId,
            orgId: session.orgId,
          },
          "Adding member to team"
        );

        if (!isCuid(id)) {
          throw new Error("Invalid team member id");
        }

        await teamMember.add(tx, { teamSlug, memberId, id });

        const team = await tx.query.team
          .where("slug", "=", teamSlug)
          .where("orgId", "=", session.orgId)
          .one()
          .run();

        if (team) {
          posthog.capture({
            distinctId: session.userId,
            event: "team_member_added",
            properties: {
              teamSlug,
              memberId,
              teamId: team?.id,
            },
            groups: {
              company: session.orgId,
              team: teamSlug,
            },
          });
        }
      },

      remove: async (tx: Transaction<Schema>, { teamSlug, memberId }: RemoveTeamMemberArgs) => {
        log.info(
          {
            teamSlug,
            memberId,
            removedBy: session.memberId,
            orgId: session.orgId,
          },
          "Removing member from team"
        );

        await teamMember.remove(tx, { teamSlug, memberId });

        const team = await tx.query.team
          .where("slug", "=", teamSlug)
          .where("orgId", "=", session.orgId)
          .one()
          .run();

        if (team) {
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
        log.info(
          {
            teamSlug,
            memberId,
            role,
            updatedBy: session.memberId,
            orgId: session.orgId,
          },
          "Updating team member role"
        );

        await teamMember.updateRole(tx, { teamSlug, memberId, role });

        const team = await tx.query.team
          .where("slug", "=", teamSlug)
          .where("orgId", "=", session.orgId)
          .one()
          .run();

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
