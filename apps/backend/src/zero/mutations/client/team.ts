import type { CustomMutatorDefs, Transaction } from "@rocicorp/zero";
import type { Schema, SessionContext } from "../..";

export interface DeleteTeamArgs {
  slug: string;
}

export const createTeamClientMutators = (session: SessionContext) =>
  ({
    team: {
      delete: async (tx: Transaction<Schema>, { slug }: DeleteTeamArgs) => {
        const team = await tx.query.team
          .whereExists("members", (q) =>
            q
              .where("memberId", "=", session.memberId)
              .where("disabled", "=", false)
              .where("role", "IN", ["Owner", "Admin"])
          )
          .where("slug", "=", slug)
          .one();

        if (!team) {
          throw new Error("Team not found or you don't have permission to delete it");
        }

        await tx.mutate.team.delete({
          id: team.id,
        });
      },
    },
  }) satisfies CustomMutatorDefs;
