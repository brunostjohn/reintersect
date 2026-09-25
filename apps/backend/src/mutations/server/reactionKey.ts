import { TransactionService } from "@reintersect/effect/clientServices";
import { ReactionKeyFromString, reactionEmojiKind } from "@reintersect/effect/schema";
import { builder } from "@reintersect/zero";
import { InvalidArgumentException } from "@reintersect/zero/effect/errors";
import { Effect, Match, Option, Schema } from "effect";

interface RequireWorkspaceReactionKeyOptions {
  readonly emoji: string;
  readonly ctx: { readonly orgId: string };
}

export const requireWorkspaceReactionKey = Effect.fn("reactionKey.requireWorkspace")(function* ({
  emoji,
  ctx,
}: RequireWorkspaceReactionKeyOptions) {
  const tx = yield* TransactionService;

  const key = yield* Schema.decode(ReactionKeyFromString)(emoji).pipe(
    Effect.catchTag("ParseError", () =>
      Effect.fail(
        new InvalidArgumentException({ message: "Invalid reaction emoji", argumentName: "emoji" }),
      ),
    ),
  );

  yield* Match.value(key).pipe(
    Match.tag("unicode", () => Effect.void),
    Match.tag("custom", ({ customEmojiId }) =>
      tx
        .run(
          builder.customEmoji
            .where("id", "=", customEmojiId)
            .where("organizationId", "=", ctx.orgId)
            .one(),
        )
        .pipe(
          Effect.flatMap(Option.fromNullable),
          Effect.catchTag("NoSuchElementException", () =>
            Effect.fail(
              new InvalidArgumentException({
                message: "Unknown custom emoji",
                argumentName: "emoji",
              }),
            ),
          ),
          Effect.asVoid,
        ),
    ),
    Match.exhaustive,
  );

  return { key, kind: reactionEmojiKind(key) };
});
