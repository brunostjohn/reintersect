import { TransactionService } from "@reintersect/effect/clientServices";
import { Effect, Option } from "effect";
import { builder } from "@/builder";
import { NotAllowedException } from "@/effect/errors";

export const assertPostOwnership = Effect.fn("post.assertOwnership.client")(function* (
  postId: string,
  memberId: string,
) {
  const tx = yield* TransactionService;

  const post = yield* tx
    .run(builder.teamMessageBoardPost.where("id", "=", postId).one())
    .pipe(Effect.andThen(Option.fromNullable));

  if (post.authorId !== memberId) {
    return yield* Effect.fail(
      new NotAllowedException({ message: "You can only modify your own posts" }),
    );
  }

  return post;
});
