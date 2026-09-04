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
import {
  captureDecisionRunEvent,
  captureDecisionRunTrace,
  DECISION_RUN_REQUESTER_SELECT,
} from "#decisions/observability";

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

interface LoadActiveDecisionRunOptions {
  readonly decisionRunId: string;
  readonly initializePrivateData?: {
    readonly anchorReplyId: string | null;
  };
}

export const loadActiveDecisionRun = Effect.fn("decision.loadActiveRun")(function* ({
  decisionRunId,
  initializePrivateData,
}: LoadActiveDecisionRunOptions) {
  const db = yield* PrismaService;

  const run = yield* db.teamMessageBoardPostDecisionRun.findUniqueOrThrow({
    where: { id: decisionRunId },
    include: {
      post: true,
      privateData: true,
      requestedByMember: DECISION_RUN_REQUESTER_SELECT,
    },
  });

  yield* Effect.annotateCurrentSpan({
    "decision.pipeline.current_version": DECISION_PIPELINE_VERSION,
    "decision.post_id": run.postId,
    "decision.run_id": run.id,
    "decision.run_status": run.status,
  });

  if (isTerminalDecisionRunStatus(run.status)) {
    return Option.none();
  }

  if (run.post.latestDecisionRunId !== run.id) {
    const now = yield* Clock.currentTimeMillis;

    yield* advanceActiveDecisionRun(run.id, {
      status: "superseded",
      completedAt: new Date(now),
    });
    yield* captureDecisionRunEvent({
      run,
      capture: (session) =>
        session.capture("decision_superseded", {
          post_id: run.postId,
          decision_run_id: run.id,
          reason: "stale_pointer",
          $insert_id: `decision-superseded-${run.id}`,
        }),
    });

    return Option.none();
  }

  const requestedByMemberId = Option.getOrThrowWith(
    Option.fromNullable(run.requestedByMemberId),
    () => new Error("Decision run has no resolver"),
  );
  const privateData = yield* Option.fromNullable(run.privateData).pipe(
    Option.match({
      onNone: () =>
        Effect.gen(function* () {
          const { anchorReplyId } = yield* Option.fromNullable(initializePrivateData);

          return yield* db.teamMessageBoardPostDecisionRunPrivate.upsert({
            where: { runId: run.id },
            create: {
              runId: run.id,
              anchorReplyId,
              pipelineVersion: DECISION_PIPELINE_VERSION,
            },
            update: {},
          });
        }),
      onSome: Effect.succeed,
    }),
  );
  const activeRun = { ...run, requestedByMemberId, privateData };

  yield* Effect.annotateCurrentSpan({
    "decision.pipeline.stored_version": privateData.pipelineVersion,
  });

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
    yield* captureDecisionRunTrace({
      decisionRunId: activeRun.id,
      status: "failed",
      failureCode: "pipeline-version-mismatch",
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
    include: { post: true, requestedByMember: DECISION_RUN_REQUESTER_SELECT },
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
    .updateMany({
      where: { runId: decisionRunId },
      data: { failureCode },
    })
    .pipe(Effect.when(() => current && failed));
  yield* captureDecisionRunTrace({ decisionRunId, status: "failed", failureCode }).pipe(
    Effect.when(() => current && failed),
  );
  yield* captureDecisionRunEvent({
    run,
    capture: (session) =>
      session.capture("decision_failed", {
        post_id: run.postId,
        decision_run_id: decisionRunId,
        failure_code: failureCode,
        stage: run.status,
        $insert_id: `decision-failed-${decisionRunId}`,
      }),
  }).pipe(Effect.when(() => current && failed));
});
