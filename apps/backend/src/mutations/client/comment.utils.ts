import { TransactionService } from "@reintersect/effect/clientServices";
import { Effect, Option } from "effect";
import { builder } from "@/zero/builder";
import { NotAllowedException } from "@/zero/effect/errors";

export const assertCommentOwnership = Effect.fn("comment.assertOwnership.client")(function* (
  commentId: string,
  memberId: string,
) {
  const tx = yield* TransactionService;

  const comment = yield* tx
    .run(builder.teamMessageBoardPostComment.where("id", "=", commentId).one())
    .pipe(Effect.andThen(Option.fromNullable));

  if (comment.authorId !== memberId) {
    return yield* Effect.fail(
      new NotAllowedException({ message: "You can only modify your own comments" }),
    );
  }

  return comment;
});
