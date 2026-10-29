import type { SessionCtx } from "@reintersect/zero/helpers";
import { invalidateStoryPublicLinks } from "@reintersect/background-jobs";
import { audienceOf, loadMergeCompatibility } from "@reintersect/background-jobs/stories/access";
import { TransactionService } from "@reintersect/effect/clientServices";
import { AnalyticsService } from "@reintersect/effect/services";
import { defer } from "@reintersect/effect/utils";
import { builder } from "@reintersect/zero";
import { NotAllowedException } from "@reintersect/zero/effect/errors";
import { readableNarrowedStory } from "@reintersect/zero/helpers";
import {
  STORY_MERGE_NARROWER_MESSAGE,
  STORY_UNAVAILABLE_MESSAGE,
  StoryMergeArgsSchema,
  storyClientMutators,
} from "@reintersect/zero/mutations";
import { Array, Clock, Effect, Either, Option } from "effect";
import { publishStoryAccessChange } from "#collab/auth/publish";
import { recordStoryLabels } from "#mutations/server/stories/labels";
import { StoryScheduler } from "#mutations/server/stories/scheduler";
import { defineServerEffectMutator } from "#zero/effect/server";

const storyUnavailable = () =>
  Effect.fail(new NotAllowedException({ message: STORY_UNAVAILABLE_MESSAGE }));

const readableAudience = Effect.fn("stories.merge.readableAudience")(function* (
  ctx: SessionCtx,
  storyId: string,
) {
  const tx = yield* TransactionService;

  const story = yield* tx.run(
    readableNarrowedStory(ctx)(builder.story.where("id", "=", storyId)).one(),
  );

  return yield* Option.match(Option.flatMap(Option.fromNullable(story), audienceOf), {
    onNone: storyUnavailable,
    onSome: Effect.succeed,
  });
});

export const storyMergeServerMutators = {
  merge: defineServerEffectMutator(
    StoryMergeArgsSchema,
    Effect.fn("stories.merge.server")(function* ({ args: { storyId, intoStoryId }, ctx }) {
      const tx = yield* TransactionService;
      const analytics = yield* AnalyticsService;
      const scheduler = yield* StoryScheduler;

      const source = yield* readableAudience(ctx, storyId);
      const target = yield* readableAudience(ctx, intoStoryId);
      const compatibility = yield* loadMergeCompatibility({
        organizationId: ctx.orgId,
        source,
        target,
      });

      if (Either.isLeft(compatibility))
        return yield* new NotAllowedException({ message: STORY_MERGE_NARROWER_MESSAGE });

      yield* storyClientMutators.merge.effect({ args: { storyId, intoStoryId }, ctx });

      const now = yield* Clock.currentTimeMillis;
      const earlier = yield* tx.run(
        builder.story
          .where("mergedIntoStoryId", "=", storyId)
          .where("organizationId", "=", ctx.orgId),
      );

      yield* tx.mutate.story.update({
        id: storyId,
        mergedIntoStoryId: intoStoryId,
        updatedAt: now,
      });
      yield* Effect.forEach(
        earlier,
        ({ id }) => tx.mutate.story.update({ id, mergedIntoStoryId: intoStoryId, updatedAt: now }),
        { discard: true },
      );
      yield* recordStoryLabels({
        ctx,
        storyId,
        correction: { kind: "merge", payload: { intoStoryId } },
        steer: { kind: "merge", relatedStoryId: intoStoryId },
      });
      yield* defer(
        scheduler.requestMerge({
          organizationId: ctx.orgId,
          storyId,
          intoStoryId,
          requestedByMemberId: ctx.memberId,
        }),
        invalidateStoryPublicLinks({ storyIds: [storyId, ...Array.map(earlier, ({ id }) => id)] }),
        analytics
          .sessionFromCtx(ctx)
          .capture("story_corrected", { story_id: storyId, kind: "merge" }),
      );
      yield* defer(publishStoryAccessChange({ _tag: "story", storyId }));
    }),
  ),
};
