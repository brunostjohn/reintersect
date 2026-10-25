import type {
  CallSchedulingService,
  ScheduleCallCapEndOptions,
  ScheduleCallFinalizeOptions,
  ScheduleCallListenOptions,
  ScheduleCallNudgeOptions,
  ScheduleCallSummarizeOptions,
  ScheduleDmCallSettleOptions,
  SchedulePublicRecapRevalidationOptions,
  ScheduleRecapEmailOptions,
  ScheduleRefineSpeakersOptions,
  ScheduleVoicesNudgeOptions,
} from "#calls/scheduling";
import { Context, Effect, Layer } from "effect";
import { CallScheduling } from "#calls/scheduling";

export const callSchedulingNoop: CallSchedulingService = {
  scheduleSummarize: () => Effect.void,
  scheduleFinalize: () => Effect.void,
  scheduleCapEnd: () => Effect.void,
  scheduleListen: () => Effect.void,
  scheduleRemoveCallNotifications: () => Effect.void,
  scheduleRecapEmail: () => Effect.void,
  schedulePublicRecapRevalidation: () => Effect.void,
  scheduleDmCallSettle: () => Effect.void,
  scheduleNudge: () => Effect.void,
  scheduleRefineSpeakers: () => Effect.void,
  scheduleVoicesNudge: () => Effect.void,
};

export const CallSchedulingNoop = Layer.succeed(CallScheduling, callSchedulingNoop);

export type RecordedCallSchedule =
  | { readonly kind: "summarize"; readonly options: ScheduleCallSummarizeOptions }
  | { readonly kind: "finalize"; readonly options: ScheduleCallFinalizeOptions }
  | { readonly kind: "capEnd"; readonly options: ScheduleCallCapEndOptions }
  | { readonly kind: "listen"; readonly options: ScheduleCallListenOptions }
  | { readonly kind: "removeCallNotifications"; readonly options: { readonly callId: string } }
  | { readonly kind: "recapEmail"; readonly options: ScheduleRecapEmailOptions }
  | {
      readonly kind: "publicRecapRevalidation";
      readonly options: SchedulePublicRecapRevalidationOptions;
    }
  | { readonly kind: "dmCallSettle"; readonly options: ScheduleDmCallSettleOptions }
  | { readonly kind: "nudge"; readonly options: ScheduleCallNudgeOptions }
  | { readonly kind: "refineSpeakers"; readonly options: ScheduleRefineSpeakersOptions }
  | { readonly kind: "voicesNudge"; readonly options: ScheduleVoicesNudgeOptions };

export class CallSchedulingTest extends Context.Tag(
  "@reintersect/background-jobs/testFixtures/CallSchedulingTest",
)<CallSchedulingTest, { readonly getScheduled: Effect.Effect<RecordedCallSchedule[]> }>() {}

const CallSchedulingTestLive = Layer.sync(CallSchedulingTest, () => {
  const scheduled: RecordedCallSchedule[] = [];

  return { getScheduled: Effect.succeed(scheduled) };
});

const CallSchedulingRecorder = Layer.effect(
  CallScheduling,
  Effect.map(CallSchedulingTest, ({ getScheduled }) => {
    const record = (entry: RecordedCallSchedule) =>
      Effect.flatMap(getScheduled, (scheduled) =>
        Effect.sync(() => {
          scheduled.push(entry);
        }),
      );

    return {
      scheduleSummarize: (options) => record({ kind: "summarize", options }),
      scheduleFinalize: (options) => record({ kind: "finalize", options }),
      scheduleCapEnd: (options) => record({ kind: "capEnd", options }),
      scheduleListen: (options) => record({ kind: "listen", options }),
      scheduleRemoveCallNotifications: (callId) =>
        record({ kind: "removeCallNotifications", options: { callId } }),
      scheduleRecapEmail: (options) => record({ kind: "recapEmail", options }),
      schedulePublicRecapRevalidation: (options) =>
        record({ kind: "publicRecapRevalidation", options }),
      scheduleDmCallSettle: (options) => record({ kind: "dmCallSettle", options }),
      scheduleNudge: (options) => record({ kind: "nudge", options }),
      scheduleRefineSpeakers: (options) => record({ kind: "refineSpeakers", options }),
      scheduleVoicesNudge: (options) => record({ kind: "voicesNudge", options }),
    } satisfies CallSchedulingService;
  }),
);

export const CallSchedulingTestLayer = Layer.mergeAll(
  CallSchedulingTestLive,
  CallSchedulingRecorder.pipe(Layer.provide(CallSchedulingTestLive)),
);
