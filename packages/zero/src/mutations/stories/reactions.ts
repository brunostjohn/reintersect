import { TransactionService } from "@reintersect/effect/clientServices";
import { storyReactionAnchorKey } from "@reintersect/tiptap/isomorphic/story/attrs";
import { Effect, Option } from "effect";
import { builder } from "#builder";
import { defineEffectMutator } from "#effect/client";
import { AlreadyExistsException } from "#effect/errors";
import { gateColumns, readableStoryRow } from "#helpers/index";
import { assertPassesGate, findReadableStory, unavailable } from "#mutations/stories/access";
import { StoryReactArgsSchema, StoryUnreactArgsSchema } from "#mutations/stories/schemas";

export const storyReactionClientMutators = {
  react: defineEffectMutator(
    StoryReactArgsSchema,
    Effect.fn("stories.react.client")(function* ({
      args: { id, storyId, emoji, createdAt, anchor, gate },
      ctx,
    }) {
      const tx = yield* TransactionService;

      yield* findReadableStory({ ctx, storyId });
      yield* assertPassesGate({ ctx, gate });

      const anchorKey = storyReactionAnchorKey(anchor);
      const existing = yield* tx.run(
        builder.storyReaction
          .where("storyId", "=", storyId)
          .where("memberId", "=", ctx.memberId)
          .where("emoji", "=", emoji)
          .where("anchorKey", "=", anchorKey)
          .one(),
      );

      if (existing !== undefined)
        return yield* new AlreadyExistsException({
          message: "Reaction already exists",
          entityName: "storyReaction",
        });

      yield* tx.mutate.storyReaction.insert({
        id,
        storyId,
        memberId: ctx.memberId,
        emoji,
        anchor: anchor ?? null,
        anchorKey,
        createdAt,
        ...gateColumns(gate),
      });
    }),
  ),
  unreact: defineEffectMutator(
    StoryUnreactArgsSchema,
    Effect.fn("stories.unreact.client")(function* ({ args: { storyId, emoji, anchorKey }, ctx }) {
      const tx = yield* TransactionService;

      const reaction = yield* tx
        .run(
          builder.storyReaction
            .where("storyId", "=", storyId)
            .where("memberId", "=", ctx.memberId)
            .where("emoji", "=", emoji)
            .where("anchorKey", "=", anchorKey)
            .where(readableStoryRow(ctx))
            .one(),
        )
        .pipe(
          Effect.andThen(Option.fromNullable),
          Effect.catchTag("NoSuchElementException", unavailable("That reaction isn't available.")),
        );

      yield* tx.mutate.storyReaction.delete({ id: reaction.id });
    }),
  ),
};
