import type { CustomMutatorDefs, Transaction } from "@rocicorp/zero";
import type { Schema, SessionContext } from "../..";
import { createTeamClientMutators, type CreateTeamArgs } from "../client/team";
import { novu } from "@/novu";
import { posthog } from "@/posthog";
import { createNewCirclePostTopicKey } from "@/notifications";
import { captureException } from "@sentry/bun";
import { log } from "@/log";

export const createTeamServerMutators = (session: SessionContext) => {
  const { team, ...rest } = createTeamClientMutators(session);

  return {
    ...rest,
    team: {
      create: async (tx: Transaction<Schema>, { name, slug, emoji }: CreateTeamArgs) => {
        await team.create(tx, { name, slug, emoji });

        const createdTeam = await tx.query.team
          .where("slug", "=", slug)
          .where("orgId", "=", session.orgId)
          .one();

        if (!createdTeam) {
          throw new Error("Team not found after creation");
        }

        try {
          await novu.topics.create(
            {
              key: createNewCirclePostTopicKey(session.orgId, createdTeam.id),
              name: name,
            },
            createNewCirclePostTopicKey(session.orgId, createdTeam.id)
          );
        } catch (error) {
          captureException(error);
          log.warn({ error }, "Error creating Novu topic for team");
          throw new Error("Failed to create team");
        }

        posthog.capture({
          distinctId: session.userId,
          event: "team_created",
          groups: {
            company: session.orgId,
            team: slug,
          },
        });
      },
      delete: async (tx: Transaction<Schema>, { slug }: { slug: string }) => {
        const teamData = await tx.query.team
          .whereExists("members", (q) =>
            q
              .where("memberId", "=", session.memberId)
              .where("disabled", "=", false)
              .where("role", "IN", ["Owner", "Admin"])
          )
          .where("slug", "=", slug)
          .one();

        if (!teamData) {
          throw new Error("Team not found or you don't have permission to delete it");
        }

        try {
          await novu.topics.delete(
            createNewCirclePostTopicKey(session.orgId, teamData.id),
            createNewCirclePostTopicKey(session.orgId, teamData.id)
          );
        } catch (error) {
          captureException(error);
          log.warn({ error }, "Error deleting Novu topic for team");
          throw new Error("Failed to delete team");
        }

        await tx.mutate.team.delete({
          id: teamData.id,
        });

        posthog.capture({
          distinctId: session.userId,
          event: "team_deleted",
          groups: {
            company: session.orgId,
            team: slug,
          },
        });
      },
    },
  } satisfies CustomMutatorDefs;
};
