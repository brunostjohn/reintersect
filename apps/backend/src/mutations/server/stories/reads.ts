import { StoryIdArgsSchema, storyClientMutators } from "@reintersect/zero/mutations";
import { Effect } from "effect";
import { defineServerEffectMutator } from "#zero/effect/server";

export const storyReadServerMutators = {
  markRead: defineServerEffectMutator(
    StoryIdArgsSchema,
    Effect.fn("stories.markRead.server")(function* ({ args, ctx }) {
      yield* storyClientMutators.markRead.effect({ args, ctx });
    }),
  ),
};
