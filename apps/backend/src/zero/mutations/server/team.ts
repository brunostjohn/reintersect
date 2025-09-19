import type { CustomMutatorDefs, Transaction } from "@rocicorp/zero";
import type { Schema, SessionContext } from "../..";
import { createTeamClientMutators, type CreateTeamArgs } from "../client/team";
import { novu } from "@/novu";
import { posthog } from "@/posthog";
import { createNewCirclePostTopicKey } from "@/notifications";
import { captureException } from "@sentry/bun";
import { log } from "@/log";
import { isCuid } from "@paralleldrive/cuid2";
import emojiRegex from "emoji-regex";

const isAlphanumeric = (str: string) => /^[a-zA-Z0-9_-]*$/.test(str);

const isEmoji = (str: string) => {
  const trimmed = str.trim();
  if (!trimmed) return false;

  const regex = emojiRegex();
  const matches = Array.from(trimmed.matchAll(regex)).map((m) => m[0]);

  return matches.length === 1 && matches[0] === trimmed;
};

export const createTeamServerMutators = (session: SessionContext) => {
  const { team, ...rest } = createTeamClientMutators(session);

  return {
    ...rest,
    team: {
      create: async (
        tx: Transaction<Schema>,
        { id, teamMemberId, slug, name, emoji }: CreateTeamArgs
      ) => {
        if (!isCuid(id)) {
          throw new Error("Invalid team id");
        }

        if (!isCuid(teamMemberId)) {
          throw new Error("Invalid team member id");
        }

        if (!isAlphanumeric(slug)) {
          throw new Error("Invalid slug");
        }

        if (!isEmoji(emoji)) {
          throw new Error("Invalid emoji");
        }

        await team.create(tx, { id, teamMemberId, slug, name, emoji });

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
              name,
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
