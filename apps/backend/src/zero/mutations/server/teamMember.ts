import { SessionContext, Schema } from "@/zero";
import { Transaction, CustomMutatorDefs } from "@rocicorp/zero";
import {
  AddTeamMemberArgs,
  RemoveTeamMemberArgs,
  SubscribeTeamMemberArgs,
  UnsubscribeTeamMemberArgs,
  UpdateTeamMemberRoleArgs,
  createTeamMemberClientMutators,
} from "../client";
import { posthog } from "@/posthog";
import { log } from "@/log";
import { isCuid } from "@paralleldrive/cuid2";
import { createNewCirclePostTopicKey } from "@/notifications";
import { novu } from "@/novu";

export const createTeamMemberServerMutators = (session: SessionContext) => {
  const { teamMember, ...rest } = createTeamMemberClientMutators(session);

  return {
    ...rest,
    teamMember: {
      ...teamMember,
      add: async (tx: Transaction<Schema>, { teamSlug, memberId, id }: AddTeamMemberArgs) => {
        log.info("Adding member to team", {
          teamSlug,
          memberId,
          addedBy: session.memberId,
          orgId: session.orgId,
        });

        if (!isCuid(id)) {
          throw new Error("Invalid team member id");
        }

        await teamMember.add(tx, { teamSlug, memberId, id });

        const team = await tx.query.team
          .where("slug", "=", teamSlug)
          .where("orgId", "=", session.orgId)
          .one();

        if (team) {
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
        log.info("Removing member from team", {
          teamSlug,
          memberId,
          removedBy: session.memberId,
          orgId: session.orgId,
        });

        await teamMember.remove(tx, { teamSlug, memberId });

        const team = await tx.query.team
          .where("slug", "=", teamSlug)
          .where("orgId", "=", session.orgId)
          .one();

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

      subscribe: async (
        tx: Transaction<Schema>,
        { teamSlug, memberId }: SubscribeTeamMemberArgs
      ) => {
        await teamMember.subscribe(tx, { teamSlug, memberId });

        const team = await tx.query.team
          .where("slug", "=", teamSlug)
          .where("orgId", "=", session.orgId)
          .one();

        if (!team) {
          throw new Error("Team not found");
        }

        await novu.topics.subscriptions.create(
          {
            subscriberIds: [memberId],
          },
          createNewCirclePostTopicKey(session.orgId, team.id)
        );
      },

      unsubscribe: async (
        tx: Transaction<Schema>,
        { teamSlug, memberId }: UnsubscribeTeamMemberArgs
      ) => {
        await teamMember.unsubscribe(tx, { teamSlug, memberId });

        const team = await tx.query.team
          .where("slug", "=", teamSlug)
          .where("orgId", "=", session.orgId)
          .one();

        if (!team) {
          throw new Error("Team not found");
        }

        await novu.topics.subscriptions.delete(
          {
            subscriberIds: [memberId],
          },
          createNewCirclePostTopicKey(session.orgId, team.id)
        );
      },
    },
  } satisfies CustomMutatorDefs;
};
