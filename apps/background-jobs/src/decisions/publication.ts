import type { PrismaConnectionError, PrismaTransactionConflictError } from "@reintersect/database";
import type { JSONContent } from "@tiptap/core";
import { PrismaService } from "@reintersect/database";
import { countResourceCitations } from "@reintersect/decisions";
import { Clock, Effect } from "effect";
import { scheduleDecisionPublished } from "#circleChat/status/decision";
import { enqueueDecisionDeliveries } from "#connect/decisionCard";
import {
  captureDecisionRunEvent,
  captureDecisionRunTrace,
  DECISION_RUN_REQUESTER_SELECT,
} from "#decisions/observability";
import { Notifications } from "#exports/services/notifications";
import { MemoryScheduling } from "#memory/scheduling";
import { SearchSyncScheduler } from "#services/searchSync";

interface PublishCurrentDecisionRunOptions {
  decisionRunId: string;
  failureCode: "publication-delivery-incomplete" | null;
}

interface DeliverPublishedDecisionOptions {
  decisionId: string;
  decisionRunId: string;
  postId: string;
  requestedByMemberId: string | null;
}

export const publishCurrentDecisionRun = Effect.fn("decision.publishCurrentRun")(function* ({
  decisionRunId,
  failureCode,
}: PublishCurrentDecisionRunOptions) {
  const db = yield* PrismaService;
  const now = yield* Clock.currentTimeMillis;

  yield* Effect.annotateCurrentSpan({
    "decision.run_id": decisionRunId,
    "decision.stage": "publish",
  });

  const published = yield* db.teamMessageBoardPostDecisionRun.updateMany({
    where: {
      id: decisionRunId,
      status: "publishing",
      post: { latestDecisionRunId: decisionRunId },
    },
    data: {
      status: "published",
      failureReason: null,
      completedAt: new Date(now),
    },
  });
  yield* db.teamMessageBoardPostDecisionRunPrivate
    .update({
      where: { runId: decisionRunId },
      data: { failureCode },
    })
    .pipe(Effect.when(() => published.count > 0));
  yield* captureDecisionRunTrace({ decisionRunId, status: "published", failureCode }).pipe(
    Effect.when(() => published.count > 0),
  );
  yield* Effect.gen(function* () {
    const run = yield* db.teamMessageBoardPostDecisionRun.findUniqueOrThrow({
      where: { id: decisionRunId },
      select: {
        postId: true,
        createdAt: true,
        resultDecisionId: true,
        decision: {
          select: {
            document: true,
            participants: { select: { role: true } },
            resources: {
              select: {
                provider: true,
                citationCount: true,
                coverage: true,
                unavailableReason: true,
              },
            },
            event: { select: { id: true } },
          },
        },
        post: { select: { teamId: true } },
        requestedByMember: DECISION_RUN_REQUESTER_SELECT,
      },
    });

    yield* captureDecisionRunEvent({
      run,
      capture: (session) =>
        session.capture("decision_published", {
          post_id: run.postId,
          decision_run_id: decisionRunId,
          decision_id: run.resultDecisionId ?? undefined,
          post_event_id: run.decision?.event?.id,
          latency_ms: now - run.createdAt.getTime(),
          delivery_incomplete: failureCode !== null,
          participant_count: run.decision?.participants.length ?? 0,
          action_owner_count:
            run.decision?.participants.filter(({ role }) => role === "action_owner").length ?? 0,
          resource_count: run.decision?.resources.length ?? 0,
          call_resource_count:
            run.decision?.resources.filter(({ provider }) => provider === "Reintersect").length ??
            0,
          call_cited_count:
            run.decision?.resources.filter(
              ({ provider, citationCount }) => provider === "Reintersect" && citationCount > 0,
            ).length ?? 0,
          resource_cited_count:
            run.decision?.resources.filter(({ citationCount }) => citationCount > 0).length ?? 0,
          resource_partial_count:
            run.decision?.resources.filter(
              ({ coverage, unavailableReason }) =>
                coverage === "partial" && unavailableReason === null,
            ).length ?? 0,
          resource_unavailable_count:
            run.decision?.resources.filter(({ unavailableReason }) => unavailableReason !== null)
              .length ?? 0,
          resource_citation_count: run.decision
            ? countResourceCitations(run.decision.document as JSONContent)
            : 0,
          $insert_id: `decision-published-${decisionRunId}`,
        }),
    });
  }).pipe(Effect.when(() => published.count > 0));
});

export const deliverPublishedDecision = Effect.fn("decision.deliverPublishedDecision")(function* ({
  decisionId,
  decisionRunId,
  postId,
  requestedByMemberId,
}: DeliverPublishedDecisionOptions) {
  const notify = yield* Notifications;
  const memoryScheduling = yield* MemoryScheduling;
  const searchSync = yield* SearchSyncScheduler;

  const cardsNotQueued = ({ _tag }: PrismaConnectionError | PrismaTransactionConflictError) =>
    Effect.logWarning("Couldn't queue the connected decision cards", {
      error: _tag,
      decisionId,
      postId,
    });

  yield* Effect.annotateCurrentSpan({
    "decision.id": decisionId,
    "decision.post_id": postId,
    "decision.run_id": decisionRunId,
    "decision.stage": "deliver",
  });

  yield* notify("post-decided", {
    payload: { postId, decisionId },
    actorId: requestedByMemberId ?? undefined,
    idempotencyKey: decisionId,
  });
  yield* searchSync.schedulePostSync(postId);
  yield* searchSync.schedulePostDecisionSync(postId);
  yield* memoryScheduling.scheduleDecisionMirror({ decisionId, postId }).pipe(
    Effect.catchAll((error) =>
      Effect.logWarning("Couldn't queue the decision memory mirror", {
        decisionId,
        jobId: error.jobId,
        postId,
      }),
    ),
  );
  yield* enqueueDecisionDeliveries({ decisionId, postId }).pipe(
    Effect.catchTags({
      PrismaConnectionError: cardsNotQueued,
      PrismaTransactionConflictError: cardsNotQueued,
    }),
  );
  yield* scheduleDecisionPublished({ postId, decisionId });
  yield* publishCurrentDecisionRun({ decisionRunId, failureCode: null });
});
