import type { Transaction } from "@rocicorp/zero";
import type { CustomMutatorDefs } from "../effectHelpers";
import type { Schema, SessionContext } from "../..";

export interface CreateTeamArgs {
  name: string;
  slug: string;
  emoji: string;
  id: string;
  teamMemberId: string;
}

export interface DeleteTeamArgs {
  slug: string;
}

export const createTeamClientMutators = (session: SessionContext) =>
  ({
    team: {
      create: async (
        tx: Transaction<Schema>,
        { name, slug, emoji, id: teamId, teamMemberId }: CreateTeamArgs
      ) => {
        const existingTeam = await tx.query.team
          .where("slug", "=", slug)
          .where("orgId", "=", session.orgId)
          .one()
          .run();

        if (existingTeam) {
          throw new Error("Slug already exists");
        }

        await tx.mutate.team.insert({
          id: teamId,
          name,
          slug,
          emoji,
          orgId: session.orgId,
        });

        await tx.mutate.teamMember.insert({
          id: teamMemberId,
          teamId,
          memberId: session.memberId,
          role: "Owner",
          disabled: false,
          subscribed: true,
          createdAt: new Date().getTime(),
          updatedAt: new Date().getTime(),
        });
      },
      delete: async (tx: Transaction<Schema>, { slug }: DeleteTeamArgs) => {
        const team = await tx.query.team
          .whereExists("teamMembers", (q) =>
            q
              .where("memberId", "=", session.memberId)
              .where("disabled", "=", false)
              .where("role", "IN", ["Owner", "Admin"])
          )
          .where("slug", "=", slug)
          .one()
          .run();

        if (!team) {
          throw new Error("Team not found or you don't have permission to delete it");
        }

        await tx.mutate.team.delete({
          id: team.id,
        });
      },
    },
  }) satisfies CustomMutatorDefs;
