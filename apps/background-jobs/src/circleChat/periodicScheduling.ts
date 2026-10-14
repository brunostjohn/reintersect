import type { ProactiveCandidate } from "#circleChat/proactive/candidate";
import type { AddJobError, GetQueueError } from "#exports/errors/index";
import type { QuietWindow } from "#lib/jobs/quietWindow";
import { Array, Context, Effect, Layer, Ref } from "effect";

export type SmalltalkRunTrigger = "sweep" | "more";

export interface ScheduleCircleJobOptions {
  readonly teamId: string;
  readonly requestKey: string;
}

export interface ScheduleConsolidationOptions extends ScheduleCircleJobOptions {
  readonly day: string;
}

export interface ScheduleProactiveCheckOptions extends ScheduleCircleJobOptions {
  readonly candidate: ProactiveCandidate;
}

export interface ScheduleSmalltalkWindowOptions {
  readonly teamId: string;
  readonly window: QuietWindow;
  readonly nowMs: number;
}

export interface ScheduleSmalltalkRunOptions {
  readonly teamId: string;
  readonly trigger: SmalltalkRunTrigger;
  readonly key: string;
}

type Scheduled = Effect.Effect<void, AddJobError | GetQueueError>;

export interface CircleChatPeriodicSchedulingService {
  readonly statusProposals: (options: ScheduleCircleJobOptions) => Scheduled;
  readonly consolidation: (options: ScheduleConsolidationOptions) => Scheduled;
  readonly proactiveCheck: (options: ScheduleProactiveCheckOptions) => Scheduled;
  readonly smalltalkWindow: (options: ScheduleSmalltalkWindowOptions) => Scheduled;
  readonly smalltalkRun: (options: ScheduleSmalltalkRunOptions) => Scheduled;
}

export class CircleChatPeriodicScheduling extends Context.Tag(
  "@reintersect/background-jobs/CircleChatPeriodicScheduling",
)<CircleChatPeriodicScheduling, CircleChatPeriodicSchedulingService>() {}

export type CircleChatScheduledCall =
  | ({ readonly job: "statusProposals" } & ScheduleCircleJobOptions)
  | ({ readonly job: "consolidation" } & ScheduleConsolidationOptions)
  | ({ readonly job: "proactiveCheck" } & ScheduleProactiveCheckOptions)
  | ({ readonly job: "smalltalkWindow" } & ScheduleSmalltalkWindowOptions)
  | ({ readonly job: "smalltalkRun" } & ScheduleSmalltalkRunOptions);

export class CircleChatSchedulingRecorder extends Context.Tag(
  "@reintersect/background-jobs/CircleChatSchedulingRecorder",
)<CircleChatSchedulingRecorder, Ref.Ref<ReadonlyArray<CircleChatScheduledCall>>>() {}

export const CircleChatPeriodicSchedulingTest = Layer.unwrapEffect(
  Effect.gen(function* () {
    const calls = yield* Ref.make<ReadonlyArray<CircleChatScheduledCall>>([]);

    const record = (call: CircleChatScheduledCall) => Ref.update(calls, Array.append(call));

    return Layer.merge(
      Layer.succeed(CircleChatSchedulingRecorder, calls),
      Layer.succeed(CircleChatPeriodicScheduling, {
        statusProposals: (options) => record({ job: "statusProposals", ...options }),
        consolidation: (options) => record({ job: "consolidation", ...options }),
        proactiveCheck: (options) => record({ job: "proactiveCheck", ...options }),
        smalltalkWindow: (options) => record({ job: "smalltalkWindow", ...options }),
        smalltalkRun: (options) => record({ job: "smalltalkRun", ...options }),
      }),
    );
  }),
);
