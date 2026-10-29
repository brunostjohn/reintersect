import { BackgroundJobs, invalidateStoryPublicLinks } from "@reintersect/background-jobs";
import { TransactionService } from "@reintersect/effect/clientServices";
import { NotificationKeys } from "@reintersect/effect/schema";
import { AnalyticsService } from "@reintersect/effect/services";
import { defer } from "@reintersect/effect/utils";
import { builder } from "@reintersect/zero";
import {
  StoryIdArgsSchema,
  StorySetPhaseArgsSchema,
  storyClientMutators,
} from "@reintersect/zero/mutations";
import { Clock, Effect, Option } from "effect";
import { publishStoryAccessChange } from "#collab/auth/publish";
import { clampCreatedAt } from "#mutations/server/createdAt";
import { recordStoryLabels } from "#mutations/server/stories/labels";
import { StoryScheduler } from "#mutations/server/stories/scheduler";
import { defineServerEffectMutator } from "#zero/effect/server";

export const storyLifecycleServerMutators = {
  setPhase: defineServerEffectMutator(
    StorySetPhaseArgsSchema,
    Effect.fn("stories.setPhase.server")(function* ({
      args: { storyId, phase, waitingOnMemberId, changeId, at },
      ctx,
    }) {
      const tx = yield* TransactionService;
      const analytics = yield* AnalyticsService;
      const scheduler = yield* StoryScheduler;

      const before = yield* tx
        .run(builder.story.where("id", "=", storyId).where("organizationId", "=", ctx.orgId).one())
        .pipe(Effect.map(Option.fromNullable));
      const { changed } = yield* storyClientMutators.setPhase.effect({
        args: { storyId, phase, waitingOnMemberId, changeId, at: yield* clampCreatedAt(at) },
        ctx,
      });
      const { phase: fromPhase } = yield* before;

      yield* recordStoryLabels({
        ctx,
        storyId,
        correction: {
          kind: "statusSet",
          payload: { phase, fromPhase, waitingOnMemberId: waitingOnMemberId ?? null },
        },
        steer: { kind: "statusSet", beforeText: fromPhase, afterText: phase },
      }).pipe(Effect.when(() => changed));
      yield* analytics
        .sessionFromCtx(ctx)
        .capture("story_phase_set", { story_id: storyId, phase, from_phase: fromPhase })
        .pipe(
          defer,
          Effect.when(() => changed),
        );
      yield* scheduler.requestBrief({ organizationId: ctx.orgId }).pipe(
        defer,
        Effect.when(() => fromPhase !== phase),
      );
      yield* scheduler.requestSearchSync(storyId).pipe(
        defer,
        Effect.when(() => changed),
      );
    }),
  ),
  dismiss: defineServerEffectMutator(
    StoryIdArgsSchema,
    Effect.fn("stories.dismiss.server")(function* ({ args: { storyId }, ctx }) {
      const analytics = yield* AnalyticsService;
      const schedule = yield* BackgroundJobs;
      const scheduler = yield* StoryScheduler;

      const { changed } = yield* storyClientMutators.dismiss.effect({ args: { storyId }, ctx });
      const dismissedAt = yield* Clock.currentTimeMillis;

      yield* recordStoryLabels({
        ctx,
        storyId,
        correction: { kind: "dismiss", payload: {} },
        steer: { kind: "dismiss" },
      }).pipe(Effect.when(() => changed));
      yield* defer(
        invalidateStoryPublicLinks({ storyIds: [storyId] }),
        schedule("remove-notifications", {
          payload: { deleteKey: NotificationKeys.story(storyId) },
          idempotencyKey: `${storyId}-dismissed-${dismissedAt}`,
        }),
        scheduler.requestSearchSync(storyId),
        analytics
          .sessionFromCtx(ctx)
          .capture("story_corrected", { story_id: storyId, kind: "dismiss" }),
      ).pipe(Effect.when(() => changed));
      yield* defer(publishStoryAccessChange({ _tag: "story", storyId })).pipe(
        Effect.when(() => changed),
      );
    }),
  ),
  restore: defineServerEffectMutator(
    StoryIdArgsSchema,
    Effect.fn("stories.restore.server")(function* ({ args: { storyId }, ctx }) {
      const analytics = yield* AnalyticsService;
      const scheduler = yield* StoryScheduler;

      const { changed } = yield* storyClientMutators.restore.effect({ args: { storyId }, ctx });

      yield* recordStoryLabels({
        ctx,
        storyId,
        correction: { kind: "restore", payload: {} },
        steer: { kind: "restore" },
      }).pipe(Effect.when(() => changed));
      yield* defer(
        invalidateStoryPublicLinks({ storyIds: [storyId] }),
        scheduler.requestSearchSync(storyId),
        analytics
          .sessionFromCtx(ctx)
          .capture("story_corrected", { story_id: storyId, kind: "restore" }),
      ).pipe(Effect.when(() => changed));
      yield* defer(publishStoryAccessChange({ _tag: "story", storyId })).pipe(
        Effect.when(() => changed),
      );
    }),
  ),
  requestUpdate: defineServerEffectMutator(
    StoryIdArgsSchema,
    Effect.fn("stories.requestUpdate.server")(function* ({ args: { storyId }, ctx }) {
      const analytics = yield* AnalyticsService;
      const scheduler = yield* StoryScheduler;

      const { requested } = yield* storyClientMutators.requestUpdate.effect({
        args: { storyId },
        ctx,
      });

      yield* defer(
        scheduler.requestStoryWrite({ storyId, reason: "manual" }),
        analytics.sessionFromCtx(ctx).capture("story_update_requested", { story_id: storyId }),
      ).pipe(Effect.when(() => requested));
    }),
  ),
};
