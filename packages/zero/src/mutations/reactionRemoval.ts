import type { SessionCtx } from "#helpers/types";
import { TransactionService } from "@reintersect/effect/clientServices";
import { Effect, Option } from "effect";
import { builder } from "#builder";
import { NotAllowedException } from "#effect/errors";
import { hasTeamAccessBySession } from "#helpers/index";

interface RemovableReaction {
  readonly actorId: string | null;
  readonly createdByTeamMember: { readonly memberId: string } | undefined;
}

interface AssertReactionRemovableOptions {
  readonly reaction: RemovableReaction;
  readonly teamId: string;
  readonly ctx: SessionCtx;
}

export const assertReactionRemovable = Effect.fn("reaction.assertRemovable.client")(function* ({
  reaction,
  teamId,
  ctx,
}: AssertReactionRemovableOptions) {
  const tx = yield* TransactionService;

  const allowed = yield* Option.match(Option.fromNullable(reaction.actorId), {
    onNone: () => Effect.succeed(reaction.createdByTeamMember?.memberId === ctx.memberId),
    onSome: () =>
      tx
        .run(
          hasTeamAccessBySession(
            ctx,
            "admin",
          )(builder.teamMember.where("teamId", "=", teamId)).one(),
        )
        .pipe(Effect.map((membership) => membership !== undefined)),
  });

  if (!allowed)
    return yield* new NotAllowedException({
      message: "You are not allowed to delete this reaction",
    });
});
