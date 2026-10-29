import { AnalyticsService } from "@reintersect/effect/services";
import { defer } from "@reintersect/effect/utils";
import { StoryCreateArgsSchema, storyClientMutators } from "@reintersect/zero/mutations";
import { Array, Effect, Option } from "effect";
import { clampCreatedAt } from "#mutations/server/createdAt";
import { StoryScheduler } from "#mutations/server/stories/scheduler";
import { refreshSourceGate } from "#mutations/server/stories/sourceGate";
import { defineServerEffectMutator } from "#zero/effect/server";

export const storyCreateServerMutators = {
  create: defineServerEffectMutator(
    StoryCreateArgsSchema,
    Effect.fn("stories.create.server")(function* ({
      args: { storyId, createdAt, audience, from },
      ctx,
    }) {
      const analytics = yield* AnalyticsService;
      const scheduler = yield* StoryScheduler;

      const first = Option.fromNullable(from);

      yield* storyClientMutators.create.effect({
        args: { storyId, createdAt: yield* clampCreatedAt(createdAt), audience, from },
        ctx,
      });
      yield* Effect.transposeMapOption(first, ({ id, kind, targetId }) =>
        refreshSourceGate({ ctx, sourceId: id, kind, targetId }),
      );

      const session = analytics.sessionFromCtx(ctx, {
        circleId: audience._tag === "circle" ? audience.teamId : undefined,
      });

      yield* defer(scheduler.markStoryDirty({ storyId, urgency: "urgent" })).pipe(
        Effect.when(() => Option.isSome(first)),
      );
      yield* defer(
        session.capture("story_created", {
          story_id: storyId,
          audience_kind: audience._tag,
          created_by: "person",
          source_count: Option.isSome(first) ? 1 : 0,
          unit_kinds: Array.map(Option.toArray(first), ({ kind }) => kind),
        }),
      );
    }),
  ),
};
