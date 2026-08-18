import type { SessionCtx } from "@reintersect/zero/helpers";
import { TransactionService } from "@reintersect/effect/clientServices";
import { builder } from "@reintersect/zero";
import { hasActiveTeamMemberBySession, isActiveMemberByUserId } from "@reintersect/zero/helpers";
import { Effect, Option } from "effect";

export const requireActiveMember = Effect.fn("utils.requireActiveMember")(function* (
  ctx: SessionCtx,
) {
  const tx = yield* TransactionService;

  yield* tx
    .run(isActiveMemberByUserId(ctx)(builder.member.where("id", "=", ctx.memberId)).one())
    .pipe(Effect.andThen(Option.fromNullable));
});

export const requireAccessibleTeam = Effect.fn("utils.requireAccessibleTeam")(function* (
  ctx: SessionCtx,
  teamId: string,
) {
  const tx = yield* TransactionService;

  yield* tx
    .run(hasActiveTeamMemberBySession(ctx)(builder.team.where("id", "=", teamId)).one())
    .pipe(Effect.andThen(Option.fromNullable));
});

export const requireAccessibleTeamIfSelected = (ctx: SessionCtx, teamId: string | null) =>
  Option.match(Option.fromNullable(teamId), {
    onNone: () => Effect.void,
    onSome: (selectedTeamId) => requireAccessibleTeam(ctx, selectedTeamId),
  });
