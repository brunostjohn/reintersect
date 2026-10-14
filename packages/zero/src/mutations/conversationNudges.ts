import { TransactionService } from "@reintersect/effect/clientServices";
import { Effect, Option, Schema } from "effect";
import { builder } from "#builder";
import { defineEffectMutator } from "#effect/client";
import { inAccessibleTeam, isMemberFull } from "#helpers/index";

export const DismissConversationNudgeArgsSchema = Schema.Struct({
  postId: Schema.String,
  nudge: Schema.Literal("decide", "execute", "agreed"),
  dismissedAt: Schema.Int,
});

export const conversationNudgeClientMutators = {
  dismiss: defineEffectMutator(
    DismissConversationNudgeArgsSchema,
    Effect.fn("conversationNudges.dismiss.client")(function* ({
      args: { postId, nudge, dismissedAt },
      ctx,
    }) {
      const tx = yield* TransactionService;

      yield* tx
        .run(isMemberFull(ctx)(builder.member).one())
        .pipe(Effect.andThen(Option.fromNullable));
      yield* tx
        .run(inAccessibleTeam(ctx)(builder.teamMessageBoardPost.where("id", "=", postId)).one())
        .pipe(Effect.andThen(Option.fromNullable));

      yield* tx.mutate.memberConversationNudgeDismissal.upsert({
        id: `${ctx.memberId}_${postId}_${nudge}`,
        memberId: ctx.memberId,
        postId,
        nudge,
        dismissedAt,
      });
    }),
  ),
};
