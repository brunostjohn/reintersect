import { TransactionService } from "@reintersect/effect/clientServices";
import { Array, Effect, Option, pipe } from "effect";
import { builder } from "#builder";

interface FindTeamOwnershipSuccessorOptions {
  departingMemberId: string;
  teamId: string;
}

export const findTeamOwnershipSuccessor = Effect.fn("teamOwnership.findSuccessor")(function* ({
  departingMemberId,
  teamId,
}: FindTeamOwnershipSuccessorOptions) {
  const tx = yield* TransactionService;

  const candidates = yield* tx.run(
    builder.teamMember
      .where("teamId", "=", teamId)
      .where("disabled", "=", false)
      .where("memberId", "!=", departingMemberId)
      .whereExists("member", (query) => query.where("deactivated", "=", false))
      .orderBy("createdAt", "asc"),
  );

  return pipe(
    candidates,
    Array.findFirst(({ role }) => role === "admin"),
    Option.orElse(() => Array.head(candidates)),
  );
});
