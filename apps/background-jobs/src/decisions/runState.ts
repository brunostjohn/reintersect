import type { Prisma } from "@reintersect/database";
import { PrismaService } from "@reintersect/database";
import {
  ACTIVE_DECISION_RUN_STATUSES,
  DECISION_PIPELINE_VERSION,
  type DecisionRunFailureCode,
  isTerminalDecisionRunStatus,
} from "@reintersect/decisions";
import { logAndIgnoreFailure } from "@reintersect/effect/utils";
import * as Sentry from "@sentry/node";
import { Clock, Effect, Option } from "effect";

interface CurrentDecisionCheckpointOptions {
  checkpoint: unknown;
  currentVersion: string;
  storedVersion: string | null;
}

export const isCurrentDecisionCheckpoint = ({
  checkpoint,
  currentVersion,
  storedVersion,
}: CurrentDecisionCheckpointOptions) =>
  checkpoint !== null && checkpoint !== undefined && storedVersion === currentVersion;

const PIPELINE_VERSION_MISMATCH_REASON =
  "Decision processing was updated while this run was in progress. Try again.";

interface ReportPipelineVersionMismatchOptions {
  readonly decisionRunId: string;
  readonly postId: string;
  readonly storedVersion: string;
}

const reportPipelineVersionMismatch = ({
  decisionRunId,
  postId,
  storedVersion,
}: ReportPipelineVersionMismatchOptions) =>
  Effect.sync(() =>
    Sentry.withScope((scope) => {
      scope.setTag("decision.pipeline_issue", "version_mismatch");
      scope.setContext("decision_pipeline", {
        currentVersion: DECISION_PIPELINE_VERSION,
        decisionRunId,
        postId,
        storedVersion,
      });
      Sentry.captureMessage("Decision pipeline version mismatch", "error");
    }),
  ).pipe(
    logAndIgnoreFailure({
      label: "Failed to capture decision pipeline version mismatch",
      context: { decisionRunId },
    }),
  );

export const advanceActiveDecisionRun = Effect.fn("decision.advanceActiveRun")(function* (
  decisionRunId: string,
  data: Prisma.TeamMessageBoardPostDecisionRunUpdateManyMutationInput,
) {
  const db = yield* PrismaService;

  const advanced = yield* db.teamMessageBoardPostDecisionRun.updateMany({
    where: { id: decisionRunId, status: { in: [...ACTIVE_DECISION_RUN_STATUSES] } },
    data,
  });

  return advanced.count > 0;
});

export const advanceCurrentDecisionRun = Effect.fn("decision.advanceCurrentRun")(function* (
  decisionRunId: string,
  data: Prisma.TeamMessageBoardPostDecisionRunUpdateManyMutationInput,
) {
  const db = yield* PrismaService;

  const advanced = yield* db.teamMessageBoardPostDecisionRun.updateMany({
    where: {
      id: decisionRunId,
      status: { in: [...ACTIVE_DECISION_RUN_STATUSES] },
      post: { latestDecisionRunId: decisionRunId },
    },
    data,
  });

  return advanced.count > 0;
});

export const loadActiveDecisionRun = Effect.fn("decision.loadActiveRun")(function* (
  decisionRunId: string,
) {
  const db = yield* PrismaService;
  const run = yield* db.teamMessageBoardPostDecisionRun.findUniqueOrThrow({
    where: { id: decisionRunId },
    include: { post: true, privateData: true },
  });
  const privateData = yield* Option.fromNullable(run.privateData);
  const activeRun = { ...run, privateData };

  yield* Effect.annotateCurrentSpan({
    "decision.pipeline.current_version": DECISION_PIPELINE_VERSION,
    "decision.pipeline.stored_version": privateData.pipelineVersion,
    "decision.post_id": activeRun.postId,
    "decision.run_id": activeRun.id,
    "decision.run_status": activeRun.status,
  });

  if (isTerminalDecisionRunStatus(activeRun.status)) {
    return Option.none<typeof activeRun>();
  }

  if (activeRun.post.latestDecisionRunId !== activeRun.id) {
    const now = yield* Clock.currentTimeMillis;

    yield* advanceActiveDecisionRun(activeRun.id, {
      status: "superseded",
      completedAt: new Date(now),
    });

    return Option.none<typeof activeRun>();
  }

  if (
    privateData.pipelineVersion === DECISION_PIPELINE_VERSION ||
    activeRun.status === "publishing"
  ) {
    return Option.some(activeRun);
  }

  const now = yield* Clock.currentTimeMillis;

  const failed = yield* advanceActiveDecisionRun(activeRun.id, {
    status: "failed",
    failureReason: PIPELINE_VERSION_MISMATCH_REASON,
    completedAt: new Date(now),
  });

  if (failed) {
    yield* db.teamMessageBoardPostDecisionRunPrivate.update({
      where: { runId: activeRun.id },
      data: { failureCode: "pipeline-version-mismatch" },
    });
    yield* reportPipelineVersionMismatch({
      decisionRunId: activeRun.id,
      postId: activeRun.postId,
      storedVersion: privateData.pipelineVersion,
    });
  }

  return Option.none<typeof activeRun>();
});

interface FailDecisionRunOptions {
  decisionRunId: string;
  failureCode: DecisionRunFailureCode;
  failureReason: string;
}

export const failDecisionRun = Effect.fn("decision.failRun")(function* ({
  decisionRunId,
  failureCode,
  failureReason,
}: FailDecisionRunOptions) {
  const db = yield* PrismaService;

  const now = yield* Clock.currentTimeMillis;
  const run = yield* db.teamMessageBoardPostDecisionRun.findUnique({
    where: { id: decisionRunId },
    include: { post: true },
  });

  if (run === null || isTerminalDecisionRunStatus(run.status)) {
    return;
  }

  const current = run.post.latestDecisionRunId === run.id;
  const failed = yield* advanceActiveDecisionRun(
    decisionRunId,
    current
      ? { status: "failed", failureReason, completedAt: new Date(now) }
      : { status: "superseded", completedAt: new Date(now) },
  );
  yield* db.teamMessageBoardPostDecisionRunPrivate
    .update({
      where: { runId: decisionRunId },
      data: { failureCode },
    })
    .pipe(Effect.when(() => current && failed));
});
