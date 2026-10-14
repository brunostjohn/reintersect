import type { SessionCtx } from "@reintersect/zero/helpers";
import { BackgroundJobs } from "@reintersect/background-jobs";
import { TransactionService } from "@reintersect/effect/clientServices";
import { pendingAwayWindow, touchMemberActive } from "@reintersect/effect/schema";
import { AnalyticsService } from "@reintersect/effect/services";
import { defer } from "@reintersect/effect/utils";
import { builder } from "@reintersect/zero";
import {
  ActivityDoneArgsSchema,
  ActivitySnoozeArgsSchema,
  activityItemClientMutators,
  BriefFeedbackArgsSchema,
  briefClientMutators,
  HomeLookedAtArgsSchema,
  homeClientMutators,
  loadMemberActivityState,
  writeMemberActivityState,
} from "@reintersect/zero/mutations";
import { Clock, Effect, Option } from "effect";
import { circleChatEnabled } from "#circleChat/flag";
import { defineServerEffectMutator } from "#zero/effect/server";

const recordActiveOnHomeOpen = Effect.fn("home.recordActive.server")(function* (ctx: SessionCtx) {
  const now = yield* Clock.currentTimeMillis;
  const current = yield* loadMemberActivityState(ctx);

  yield* Effect.transposeMapOption(touchMemberActive(current, now), (fields) =>
    writeMemberActivityState({ ctx, fields, exists: Option.isSome(current) }),
  );
});

const queueAwayBrief = Effect.fn("home.queueAwayBrief.server")(function* (ctx: SessionCtx) {
  const tx = yield* TransactionService;
  const schedule = yield* BackgroundJobs;

  const now = yield* Clock.currentTimeMillis;
  const state = yield* loadMemberActivityState(ctx);
  const window = Option.flatMap(state, pendingAwayWindow);
  if (Option.isNone(window)) return;

  const { startedAt, endedAt } = window.value;
  const existing = yield* tx.run(
    builder.memberBrief
      .where("memberId", "=", ctx.memberId)
      .where("windowEndedAt", "=", endedAt)
      .one(),
  );
  if (existing !== undefined) return;

  yield* tx.mutate.memberBrief.insert({
    id: `brief_${ctx.memberId}_${endedAt}`,
    memberId: ctx.memberId,
    windowStartedAt: startedAt,
    windowEndedAt: endedAt,
    status: "pending",
    sentences: [],
    fallback: false,
    createdAt: now,
    updatedAt: now,
  });
  yield* schedule("generate-home-brief", {
    payload: { memberId: ctx.memberId, windowEndedAt: endedAt },
    idempotencyKey: `${ctx.memberId}-${endedAt}`,
    attempts: 3,
    backoff: { type: "exponential", delay: 2000, jitter: 0.3 },
  }).pipe(defer);
});

export const activityServerMutators = {
  done: defineServerEffectMutator(
    ActivityDoneArgsSchema,
    Effect.fn("activity.done.server")(function* ({ args: { id, via, ...restArgs }, ctx }) {
      const analytics = yield* AnalyticsService;

      const { reason } = yield* activityItemClientMutators.done.effect({
        args: { id, via, ...restArgs },
        ctx,
      });

      yield* defer(analytics.sessionFromCtx(ctx).capture("activity_item_done", { reason, via }));
    }),
  ),
  snooze: defineServerEffectMutator(
    ActivitySnoozeArgsSchema,
    Effect.fn("activity.snooze.server")(function* ({ args: { id, preset, ...restArgs }, ctx }) {
      const analytics = yield* AnalyticsService;

      yield* activityItemClientMutators.snooze.effect({ args: { id, preset, ...restArgs }, ctx });

      yield* defer(
        analytics.sessionFromCtx(ctx).capture("activity_item_snoozed", {
          preset,
          source: preset === null ? "typed" : "preset",
        }),
      );
    }),
  ),
};

export const homeServerMutators = {
  lookedAt: defineServerEffectMutator(
    HomeLookedAtArgsSchema,
    Effect.fn("home.lookedAt.server")(function* ({ args, ctx }) {
      yield* recordActiveOnHomeOpen(ctx);
      yield* homeClientMutators.lookedAt.effect({ args, ctx });

      const enabled = yield* circleChatEnabled({ orgId: ctx.orgId, userId: ctx.userId });

      yield* queueAwayBrief(ctx).pipe(Effect.when(() => enabled));
    }),
  ),
};

export const briefServerMutators = {
  feedback: defineServerEffectMutator(
    BriefFeedbackArgsSchema,
    Effect.fn("brief.feedback.server")(function* ({ args: { id, useful, ...restArgs }, ctx }) {
      const analytics = yield* AnalyticsService;

      yield* briefClientMutators.feedback.effect({ args: { id, useful, ...restArgs }, ctx });

      yield* defer(analytics.sessionFromCtx(ctx).capture("home_brief_feedback", { useful }));
    }),
  ),
};
