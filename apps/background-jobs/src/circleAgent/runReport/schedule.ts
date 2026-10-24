import { PrismaService } from "@reintersect/database";
import { logAndIgnoreFailure } from "@reintersect/effect/utils";
import { Cause, Effect, Exit, Option } from "effect";
import { CircleAgentRunReportScheduling } from "./types";

const SCHEDULE_FAILURE_LABEL = "Couldn't schedule the circle agent's run report";

export interface ScheduleRunReportOptions {
  readonly runId: string;
  readonly streamId: string;
  readonly postId: string | null;
  readonly failed: boolean;
  readonly cancelled: boolean;
}

export const scheduleRunReport = Effect.fn("circleAgent.runReport.schedule")(
  function* ({ runId, streamId, postId, failed, cancelled }: ScheduleRunReportOptions) {
    const scheduling = yield* Effect.serviceOption(CircleAgentRunReportScheduling);

    const due = Option.filter(
      Option.all({ service: scheduling, startedIn: Option.fromNullable(postId) }),
      () => !cancelled,
    );

    yield* Effect.annotateCurrentSpan({
      "gen_ai.conversation.id": runId,
      "circle_agent.run_report_scheduled": Option.isSome(due),
    });
    yield* Effect.transposeMapOption(due, ({ service, startedIn }) =>
      service.scheduleRunReport({ runId, streamId, postId: startedIn, failed }),
    );
  },
  logAndIgnoreFailure({ label: SCHEDULE_FAILURE_LABEL }),
);

export interface ScheduleSetupFailureReportOptions {
  readonly runId: string;
  readonly streamId: string;
  readonly exit: Exit.Exit<unknown, unknown>;
}

export const scheduleSetupFailureReport = Effect.fn("circleAgent.runReport.scheduleSetupFailure")(
  function* ({ runId, streamId, exit }: ScheduleSetupFailureReportOptions) {
    const db = yield* PrismaService;

    if (Exit.isSuccess(exit) || Cause.isInterruptedOnly(exit.cause)) return;

    const run = yield* db.memberAgentConversation.findFirst({
      where: { id: runId, purpose: "execute" },
      select: { initiatedFromPostId: true },
    });

    yield* scheduleRunReport({
      runId,
      streamId,
      postId: run?.initiatedFromPostId ?? null,
      failed: true,
      cancelled: false,
    });
  },
  logAndIgnoreFailure({ label: SCHEDULE_FAILURE_LABEL }),
);
