import { prepareCallSummaryInput } from "@reintersect/calls";
import { PrismaService } from "@reintersect/database";
import { withAiTrace } from "@reintersect/effect/services";
import { Clock, Effect } from "effect";
import { invalidateSharedPublicRecap } from "#calls/publicRecapInvalidation";
import { scheduleRecapEmails } from "#calls/recapScheduling";
import { buildCallSummaryInput } from "#calls/summaryInput";
import { callSummaryModel, openRouterCallSummaryGenerate } from "#calls/summaryModel";
import { summarizePreparedCall } from "#calls/summaryPipeline";
import { recordCallSummary } from "#calls/summaryRecord";
import { loadCallSummarySource } from "#calls/summarySource";
import { loadPersistedTranscript } from "#calls/transcriptSnapshot";
import { SummarizeCallDefinition } from "#jobDefinitions/summarizeCall";
import { implementJob } from "#lib/jobs/index";
import { SearchSyncScheduler } from "#services/searchSync";

const markSummaryFailed = Effect.fn("call.summary.markFailed")(function* (callId: string) {
  const db = yield* PrismaService;

  const failed = yield* db.call.updateMany({
    where: { id: callId, processingStatus: "summarizing" },
    data: { processingStatus: "failed", processingFailure: "summary" },
  });

  yield* invalidateSharedPublicRecap(callId).pipe(Effect.when(() => failed.count > 0));
});

export const SummarizeCall = implementJob(SummarizeCallDefinition, {
  run: Effect.fn("SummarizeCallJob.run")(function* ({ callId }) {
    const db = yield* PrismaService;
    const searchSync = yield* SearchSyncScheduler;

    yield* Effect.annotateCurrentSpan({ callId });

    const call = yield* db.call.findUniqueOrThrow({
      where: { id: callId },
      select: {
        organizationId: true,
        teamId: true,
        processingStatus: true,
        createdBy: { select: { id: true, userId: true } },
      },
    });

    if (call.processingStatus !== "summarizing") {
      return yield* Effect.logInfo("Skipped a call summary that is no longer claimed", {
        callId,
        processingStatus: call.processingStatus,
      });
    }

    const transcript = yield* loadPersistedTranscript(callId);

    if (transcript.segmentCount === 0) {
      const skipped = yield* db.call.updateMany({
        where: { id: callId, processingStatus: "summarizing" },
        data: { processingStatus: "skipped" },
      });

      yield* invalidateSharedPublicRecap(callId).pipe(Effect.when(() => skipped.count > 0));
      yield* searchSync
        .scheduleCallTranscriptSync({ callId, transcriptVersion: transcript.transcriptVersion })
        .pipe(Effect.when(() => skipped.count > 0));

      return yield* Effect.logInfo("Skipped a call summary with no transcript segments", {
        callId,
      });
    }

    const source = yield* loadCallSummarySource({
      callId,
      transcriptVersion: transcript.transcriptVersion,
    });
    const input = buildCallSummaryInput(source);
    const prepared = prepareCallSummaryInput(input);
    const model = yield* callSummaryModel;

    yield* Effect.annotateCurrentSpan({
      "call.summary.chunk_count": prepared.chunks.length,
      "call.summary.token_estimate": prepared.tokenEstimate,
      "call.summary.segment_count": transcript.segmentCount,
    });

    const outcome = yield* summarizePreparedCall({
      input,
      prepared,
      generate: openRouterCallSummaryGenerate(model),
    }).pipe(
      withAiTrace({
        name: "call.summary",
        sessionId: callId,
        distinctId: call.createdBy.userId,
        groups: {
          organization: call.organizationId,
          ...(call.teamId === null ? {} : { team: call.teamId }),
        },
        properties: { feature: "call_summary", call_id: callId },
      }),
    );

    if (outcome.status === "invalid") {
      yield* Effect.logWarning("Call summary failed validation after one repair", {
        callId,
        issueCount: outcome.issues.length,
      });

      return yield* markSummaryFailed(callId);
    }

    const summaryAt = yield* Clock.currentTimeMillis;

    yield* recordCallSummary({
      callId,
      organizationId: call.organizationId,
      teamId: call.teamId,
      creator: call.createdBy,
      summary: outcome.summary,
      chunked: outcome.chunked,
      model,
      summaryAt,
      transcript,
      durationSeconds: source.durationSeconds,
      external: prepared.external,
    });
    yield* scheduleRecapEmails(callId).pipe(
      Effect.catchAll((error) =>
        Effect.logError("Call recap emails could not be scheduled", { callId, tag: error._tag }),
      ),
    );
  }),
  onFinalFailure: ({ callId }) => markSummaryFailed(callId),
});
