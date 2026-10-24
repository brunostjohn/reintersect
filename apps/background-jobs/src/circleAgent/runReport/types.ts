import type { CircleAgentRunReportOutcome } from "@reintersect/effect/services";
import type { Effect, Option } from "effect";
import type { AddJobError, GetQueueError } from "#exports/errors/index";
import { Context, Duration, Schema } from "effect";

export const CIRCLE_AGENT_RUN_REPORT_JOB_ID = "circle-agent-run-report";

export const RUN_REPORT_DELAY = Duration.seconds(10);

export const RUN_REPORT_FINAL_MESSAGE_MAX_CHARS = 3000;

export const RUN_REPORT_BRIEF_MAX_CHARS = 1500;

export const RUN_REPORT_CHANGES_MAX = 12;

export const RUN_REPORT_REFERENCES_MAX = 12;

export const RUN_REPORT_WAITING_MAX = 4;

const RUN_REPORT_SOURCE_KEY_PREFIX = "circle-agent-run-report-";

export const CircleAgentRunReportPayload = Schema.Struct({
  runId: Schema.String,
  streamId: Schema.String,
  postId: Schema.String,
  failed: Schema.Boolean,
});

export type CircleAgentRunReportPayload = typeof CircleAgentRunReportPayload.Type;

export const runReportKeyPrefix = (runId: string) => `${RUN_REPORT_SOURCE_KEY_PREFIX}${runId}-`;

export const runReportJobKey = ({ runId, streamId }: CircleAgentRunReportPayload) =>
  `${runId}-${streamId}`;

export const runReportSourceKey = (payload: CircleAgentRunReportPayload) =>
  `${RUN_REPORT_SOURCE_KEY_PREFIX}${runReportJobKey(payload)}`;

export const RunReportOutcomeSchema = Schema.Literal("complete", "failed", "waiting", "undeclared");

export const RunReportOriginSchema = Schema.TaggedStruct("RunReport", {
  runId: Schema.String,
  streamId: Schema.String,
  outcome: RunReportOutcomeSchema,
});

export type RunReportOrigin = typeof RunReportOriginSchema.Type;

export const runNeedsPeople = (outcome: CircleAgentRunReportOutcome) =>
  outcome === "failed" || outcome === "waiting";

export interface RunReportStarter {
  readonly memberId: string;
  readonly name: string;
}

export type RunChangeKind = "pull_request" | "issue" | "reference";

export interface RunChange {
  readonly kind: RunChangeKind;
  readonly title: string;
  readonly url: string;
  readonly state: Option.Option<string>;
}

export interface CircleAgentRunReport {
  readonly runId: string;
  readonly link: string;
  readonly task: string;
  readonly brief: Option.Option<string>;
  readonly outcome: CircleAgentRunReportOutcome;
  readonly outcomeSentence: Option.Option<string>;
  readonly finalMessage: Option.Option<string>;
  readonly changes: ReadonlyArray<RunChange>;
  readonly referenced: ReadonlyArray<RunChange>;
  readonly waitingOn: ReadonlyArray<string>;
  readonly starter: RunReportStarter;
}

export interface RunReportPlacement {
  readonly postId: string;
  readonly sourceReplyId: string | null;
  readonly threadRootId: string | null;
}

export interface ScheduleRunReportAfterBusyThreadOptions {
  readonly payload: CircleAgentRunReportPayload;
  readonly waitKey: string;
}

export interface CircleAgentRunReportSchedulingService {
  readonly scheduleRunReport: (
    payload: CircleAgentRunReportPayload,
  ) => Effect.Effect<void, AddJobError | GetQueueError>;
  readonly scheduleRunReportAfterBusyThread: (
    options: ScheduleRunReportAfterBusyThreadOptions,
  ) => Effect.Effect<void, AddJobError | GetQueueError>;
}

export class CircleAgentRunReportScheduling extends Context.Tag(
  "@reintersect/background-jobs/CircleAgentRunReportScheduling",
)<CircleAgentRunReportScheduling, CircleAgentRunReportSchedulingService>() {}
