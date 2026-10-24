import type { Effect } from "effect";
import type { AddJobError, GetQueueError } from "#exports/errors/index";
import type { ScheduleCircleAgentVideoWaitOptions } from "./videoWaitTypes";
import { Context, Duration, Option, Schema, String } from "effect";

export const CIRCLE_AGENT_CHECK_BACK_JOB_ID = "circle-agent-check-back";

export const CHECK_BACK_MIN_LEAD = Duration.minutes(10);

export const CHECK_BACK_MAX_LEAD = Duration.days(30);

export const CHECK_BACK_ABOUT_MAX_LENGTH = 300;

const CHECK_BACK_SOURCE_KEY_PREFIX = "circle-agent-check-back-";

export const CircleAgentCheckBackPayload = Schema.Struct({ checkBackId: Schema.String });

export type CircleAgentCheckBackPayload = typeof CircleAgentCheckBackPayload.Type;

export const circleAgentCheckBackSourceKey = (checkBackId: string) =>
  `${CHECK_BACK_SOURCE_KEY_PREFIX}${checkBackId}`;

export const checkBackIdFromSourceKey = (sourceKey: string) =>
  Option.liftPredicate(
    sourceKey.slice(CHECK_BACK_SOURCE_KEY_PREFIX.length),
    (checkBackId) =>
      sourceKey.startsWith(CHECK_BACK_SOURCE_KEY_PREFIX) && String.isNonEmpty(checkBackId),
  );

export interface ScheduleCircleAgentCheckBackOptions {
  readonly checkBackId: string;
  readonly delay: Duration.Duration;
}

export interface ScheduleCircleAgentCheckBackAfterBusyThreadOptions {
  readonly checkBackId: string;
  readonly waitKey: string;
}

export interface CircleAgentCheckBackSchedulingService {
  readonly scheduleCheckBack: (
    options: ScheduleCircleAgentCheckBackOptions,
  ) => Effect.Effect<void, AddJobError | GetQueueError>;
  readonly scheduleCheckBackAfterBusyThread: (
    options: ScheduleCircleAgentCheckBackAfterBusyThreadOptions,
  ) => Effect.Effect<void, AddJobError | GetQueueError>;
  readonly scheduleVideoWait: (
    options: ScheduleCircleAgentVideoWaitOptions,
  ) => Effect.Effect<void, AddJobError | GetQueueError>;
}

export class CircleAgentCheckBackScheduling extends Context.Tag(
  "@reintersect/background-jobs/CircleAgentCheckBackScheduling",
)<CircleAgentCheckBackScheduling, CircleAgentCheckBackSchedulingService>() {}
