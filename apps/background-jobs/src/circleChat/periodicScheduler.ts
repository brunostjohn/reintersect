import type {
  ScheduleCircleJobOptions,
  ScheduleConsolidationOptions,
  ScheduleProactiveCheckOptions,
  ScheduleSmalltalkRunOptions,
  ScheduleSmalltalkWindowOptions,
} from "#circleChat/periodicScheduling";
import { Effect, Layer } from "effect";
import { CIRCLE_CHAT_PERIODIC_JOB_OPTIONS } from "#circleChat/periodicJobs";
import { CircleChatPeriodicScheduling } from "#circleChat/periodicScheduling";
import { smalltalkWindowJob } from "#circleChat/smalltalk/window";
import { BackgroundJobs } from "#exports/services/backgroundJobs";

export const CircleChatPeriodicSchedulerLive = Layer.effect(
  CircleChatPeriodicScheduling,
  Effect.gen(function* () {
    const schedule = yield* BackgroundJobs;

    return {
      statusProposals: Effect.fn("circleChat.schedule.statusProposals")(function* ({
        teamId,
        requestKey,
      }: ScheduleCircleJobOptions) {
        yield* schedule("propose-circle-statuses", {
          payload: { teamId, requestKey },
          idempotencyKey: requestKey,
          ...CIRCLE_CHAT_PERIODIC_JOB_OPTIONS,
        });
      }),
      consolidation: Effect.fn("circleChat.schedule.consolidation")(function* ({
        teamId,
        requestKey,
        day,
      }: ScheduleConsolidationOptions) {
        yield* schedule("consolidate-circle-structure", {
          payload: { teamId, requestKey, day },
          idempotencyKey: requestKey,
          ...CIRCLE_CHAT_PERIODIC_JOB_OPTIONS,
        });
      }),
      proactiveCheck: Effect.fn("circleChat.schedule.proactiveCheck")(function* ({
        teamId,
        requestKey,
        candidate,
      }: ScheduleProactiveCheckOptions) {
        yield* schedule("verify-proactive-candidate", {
          payload: { teamId, requestKey, candidate },
          idempotencyKey: requestKey,
          ...CIRCLE_CHAT_PERIODIC_JOB_OPTIONS,
        });
      }),
      smalltalkWindow: Effect.fn("circleChat.schedule.smalltalkWindow")(function* (
        options: ScheduleSmalltalkWindowOptions,
      ) {
        yield* schedule("extract-circle-chat-smalltalk-memory", smalltalkWindowJob(options));
      }),
      smalltalkRun: Effect.fn("circleChat.schedule.smalltalkRun")(function* ({
        teamId,
        trigger,
        key,
      }: ScheduleSmalltalkRunOptions) {
        yield* schedule("extract-circle-chat-smalltalk-memory", {
          payload: { teamId, trigger },
          idempotencyKey: `${teamId}-${trigger}-${key}`,
          ...CIRCLE_CHAT_PERIODIC_JOB_OPTIONS,
        });
      }),
    };
  }),
);
