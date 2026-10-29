import type { StoryPassageAnchor } from "@reintersect/tiptap/isomorphic/story/attrs";
import { AnalyticsService } from "@reintersect/effect/services";
import { defer } from "@reintersect/effect/utils";
import { NotAllowedException } from "@reintersect/zero/effect/errors";
import {
  STORY_GATE_REFUSED_MESSAGE,
  StoryReactArgsSchema,
  StoryUnreactArgsSchema,
  storyClientMutators,
} from "@reintersect/zero/mutations";
import { Effect, Option } from "effect";
import { clampCreatedAt } from "#mutations/server/createdAt";
import { requireWorkspaceReactionKey } from "#mutations/server/reactionKey";
import { requirePassage } from "#mutations/server/stories/passages";
import { defineServerEffectMutator } from "#zero/effect/server";

export const storyReactionServerMutators = {
  react: defineServerEffectMutator(
    StoryReactArgsSchema,
    Effect.fn("stories.react.server")(function* ({
      args: { id, storyId, emoji, createdAt, anchor, gate },
      ctx,
    }) {
      const analytics = yield* AnalyticsService;

      const { kind } = yield* requireWorkspaceReactionKey({ emoji, ctx });
      const canonicalAnchor = yield* Option.match(Option.fromNullable(anchor), {
        onNone: () =>
          gate === null
            ? Effect.succeed(Option.none<StoryPassageAnchor>())
            : Effect.fail(new NotAllowedException({ message: STORY_GATE_REFUSED_MESSAGE })),
        onSome: (passage) =>
          requirePassage({ ctx, storyId, anchor: passage, gate }).pipe(Effect.asSome),
      });

      yield* storyClientMutators.react.effect({
        args: {
          id,
          storyId,
          emoji,
          createdAt: yield* clampCreatedAt(createdAt),
          anchor: Option.getOrUndefined(canonicalAnchor),
          gate,
        },
        ctx,
      });
      yield* defer(
        analytics.sessionFromCtx(ctx).capture("story_reaction_added", {
          story_id: storyId,
          anchored: anchor !== undefined,
          gated: gate !== null,
          emoji_kind: kind,
        }),
      );
    }),
  ),
  unreact: defineServerEffectMutator(
    StoryUnreactArgsSchema,
    Effect.fn("stories.unreact.server")(function* ({ args, ctx }) {
      yield* storyClientMutators.unreact.effect({ args, ctx });
    }),
  ),
};
