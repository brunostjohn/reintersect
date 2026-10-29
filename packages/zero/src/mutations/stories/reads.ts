import { TransactionService } from "@reintersect/effect/clientServices";
import { Clock, Effect, Option } from "effect";
import { builder } from "#builder";
import { defineEffectMutator } from "#effect/client";
import { readableNarrowedStory } from "#helpers/index";
import { StoryIdArgsSchema } from "#mutations/stories/schemas";

export const storyReadClientMutators = {
  markRead: defineEffectMutator(
    StoryIdArgsSchema,
    Effect.fn("stories.markRead.client")(function* ({ args: { storyId }, ctx }) {
      const tx = yield* TransactionService;
      const now = yield* Clock.currentTimeMillis;

      const story = yield* tx
        .run(readableNarrowedStory(ctx)(builder.story.where("id", "=", storyId)).one())
        .pipe(Effect.map(Option.fromNullable));
      if (Option.isNone(story)) return;

      const read = yield* tx
        .run(
          builder.memberStoryRead
            .where("memberId", "=", ctx.memberId)
            .where("storyId", "=", storyId)
            .one(),
        )
        .pipe(Effect.map(Option.fromNullable));

      yield* tx.mutate.memberStoryRead
        .upsert({ memberId: ctx.memberId, storyId, readAt: now })
        .pipe(Effect.unless(() => Option.exists(read, ({ readAt }) => readAt >= now)));
    }),
  ),
};
