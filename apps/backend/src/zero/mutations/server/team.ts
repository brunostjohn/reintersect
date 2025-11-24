import type { Transaction } from "@rocicorp/zero";
import type { CustomMutatorDefs } from "../effectServerHelpers";
import type { Schema, SessionContext } from "../..";
import { createTeamClientMutators, type CreateTeamArgs } from "../client/team";
import { posthog } from "@/posthog";
import { isCuid } from "@paralleldrive/cuid2";
import emojiRegex from "emoji-regex";
import { getMeiliIndex } from "@/meilisearch";
import { log } from "@/log";
import { getFile } from "@/fs";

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
          .one()
          .run();

        if (!createdTeam) {
          throw new Error("Team not found after creation");
        }

        const task = await getMeiliIndex("circles").addDocuments(
          [
            {
              id: createdTeam.id,
              name: createdTeam.name,
              emoji: createdTeam.emoji,
              slug: createdTeam.slug,
              orgId: createdTeam.orgId,
              image: getFile({ key: createdTeam.image }),
            },
          ],
          {
            primaryKey: "id",
          }
        );

        log.debug(task, "Added team to MeiliSearch");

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
          .whereExists("teamMembers", (q) =>
            q
              .where("memberId", "=", session.memberId)
              .where("disabled", "=", false)
              .where("role", "IN", ["Owner", "Admin"])
          )
          .where("slug", "=", slug)
          .one()
          .run();

        if (!teamData) {
          throw new Error("Team not found or you don't have permission to delete it");
        }

        await tx.mutate.team.delete({
          id: teamData.id,
        });

        const task = await getMeiliIndex("circles").deleteDocument(teamData.id);
        log.debug(task, "Deleted team from MeiliSearch");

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
