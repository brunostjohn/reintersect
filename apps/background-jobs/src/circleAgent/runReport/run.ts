import type { CircleAgentOutcome } from "@reintersect/database/generatedClient";
import type { CircleAgentRunReportOutcome } from "@reintersect/effect/services";
import type { CircleAgentRunReportPayload } from "./types";
import { PrismaService } from "@reintersect/database";
import { CIRCLE_AGENT_FLAG } from "@reintersect/effect/schema";
import { AnalyticsService } from "@reintersect/effect/services";
import { Array, Clock, Effect, Option, Schema } from "effect";
import { runClaimedTurn } from "#circleAgent/turn";
import { CircleAgentTurnSteps } from "#circleAgent/turnRunTypes";
import { completeTurn } from "#circleAgent/turnState";
import { evaluateOrganizationFlag } from "#memory/flag";
import { resolveRunReportPlacement } from "./placement";
import { loadRunEnd } from "./runEnd";
import {
  CircleAgentRunReportScheduling,
  RunReportOriginSchema,
  runNeedsPeople,
  runReportKeyPrefix,
  runReportSourceKey,
} from "./types";

const REPORT_POSTED_OUTCOMES = ["answer", "report"] as const;

const reportedFinish = Effect.fn("circleAgent.runReport.reportedFinish")(function* (
  payload: CircleAgentRunReportPayload,
) {
  const db = yield* PrismaService;

  const earlier = yield* db.circleAgentTurn.findMany({
    where: {
      sourceKey: {
        startsWith: runReportKeyPrefix(payload.runId),
        not: runReportSourceKey(payload),
      },
      status: "completed",
      outcome: { in: [...REPORT_POSTED_OUTCOMES] },
    },
    select: { origin: true },
  });

  return Array.some(earlier, ({ origin }) =>
    Option.exists(
      Schema.decodeUnknownOption(RunReportOriginSchema)(origin),
      ({ outcome }) => !runNeedsPeople(outcome),
    ),
  );
});

interface CaptureRunReportedOptions {
  readonly payload: CircleAgentRunReportPayload;
  readonly outcome: CircleAgentRunReportOutcome;
}

const captureRunReported = Effect.fn("circleAgent.runReport.capture")(function* ({
  payload,
  outcome,
}: CaptureRunReportedOptions) {
  const db = yield* PrismaService;
  const analytics = yield* AnalyticsService;

  const turn = yield* db.circleAgentTurn
    .findUnique({
      where: { sourceKey: runReportSourceKey(payload) },
      select: {
        id: true,
        organizationId: true,
        outcome: true,
        post: { select: { teamId: true } },
        triggeredByMember: { select: { id: true, userId: true } },
      },
    })
    .pipe(Effect.map(Option.fromNullable));
  const posted = Option.filter(turn, (row) =>
    Array.some(REPORT_POSTED_OUTCOMES, (posting) => posting === row.outcome),
  );

  yield* Effect.annotateCurrentSpan({ "circle_agent.run_report_posted": Option.isSome(posted) });

  yield* Effect.transposeMapOption(
    Option.flatMap(posted, (row) =>
      Option.all({
        row: Option.some(row),
        teamId: Option.fromNullable(row.post?.teamId),
        member: Option.fromNullable(row.triggeredByMember),
      }),
    ),
    ({ row, teamId, member }) =>
      analytics
        .forSubject({
          circleId: teamId,
          memberId: member.id,
          orgId: row.organizationId,
          userId: member.userId,
        })
        .capture("circle_agent_run_reported", {
          outcome,
          mentioned: runNeedsPeople(outcome),
          fallback: row.outcome === "report",
          $insert_id: `circle-agent-run-reported-${row.id}`,
        }),
  );
});

const runReportDue = Effect.fn("circleAgent.runReport.due")(function* (
  payload: CircleAgentRunReportPayload,
) {
  const steps = yield* CircleAgentTurnSteps;

  const ended = yield* loadRunEnd(payload);

  yield* Effect.annotateCurrentSpan({
    "gen_ai.conversation.id": payload.runId,
    "circle_agent.run_ended": Option.isSome(ended),
  });

  if (Option.isNone(ended)) return Option.none();

  const end = ended.value;
  const finished = yield* reportedFinish(payload);

  yield* Effect.annotateCurrentSpan({
    "circle_agent.run_report_outcome": end.outcome,
    "circle_agent.run_report_already_finished": finished,
  });

  if (finished) return Option.none();

  const workspace = yield* steps.findWorkspace(end.postId);

  if (Option.isNone(workspace)) return Option.none();

  const agentOn = yield* evaluateOrganizationFlag({
    flag: CIRCLE_AGENT_FLAG,
    organizationId: workspace.value.organizationId,
  });

  yield* Effect.annotateCurrentSpan({ "circle_agent.flag_on": agentOn });

  return Option.liftPredicate({ end, workspace: workspace.value }, () => agentOn);
});

interface SettleRunReportTurnOptions {
  readonly payload: CircleAgentRunReportPayload;
  readonly outcome: Extract<CircleAgentOutcome, "quiet" | "failed">;
}

const settleRunReportTurn = Effect.fn("circleAgent.runReport.settle")(function* ({
  payload,
  outcome,
}: SettleRunReportTurnOptions) {
  const db = yield* PrismaService;

  const turn = yield* db.circleAgentTurn.findUnique({
    where: { sourceKey: runReportSourceKey(payload) },
    select: { id: true },
  });

  yield* Effect.annotateCurrentSpan({ "circle_agent.run_report_claimed": turn !== null });
  yield* Effect.transposeMapOption(Option.fromNullable(turn), ({ id }) =>
    completeTurn({ turnId: id, outcome }),
  );
});

export const failCircleAgentRunReport = (payload: CircleAgentRunReportPayload) =>
  settleRunReportTurn({ payload, outcome: "failed" });

export const runCircleAgentRunReport = Effect.fn("circleAgent.runReport")(function* (
  payload: CircleAgentRunReportPayload,
) {
  const scheduling = yield* CircleAgentRunReportScheduling;

  const startedAt = yield* Clock.currentTimeMillis;
  const due = yield* runReportDue(payload);

  if (Option.isNone(due)) return yield* settleRunReportTurn({ payload, outcome: "quiet" });

  const { end, workspace } = due.value;
  const placement = yield* resolveRunReportPlacement({ runId: payload.runId, postId: end.postId });
  const origin = yield* Schema.encode(RunReportOriginSchema)({
    _tag: "RunReport",
    runId: payload.runId,
    streamId: payload.streamId,
    outcome: end.outcome,
  }).pipe(Effect.orDie);
  const progress = yield* runClaimedTurn({
    claim: {
      sourceKey: runReportSourceKey(payload),
      organizationId: workspace.organizationId,
      postId: placement.postId,
      sourceReplyId: placement.sourceReplyId,
      threadRootId: placement.threadRootId,
      triggeredByMemberId: end.ownerMemberId,
      trigger: "runReport",
      origin,
    },
    circleId: workspace.circleId,
    startedAt,
    retryLater: (waitKey) => scheduling.scheduleRunReportAfterBusyThread({ payload, waitKey }),
  });

  if (progress === "waiting") return;

  yield* captureRunReported({ payload, outcome: end.outcome });
});
