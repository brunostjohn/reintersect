import type { Prisma } from "@reintersect/database";
import { prepareCallSummaryInput, summaryHandleGroups } from "@reintersect/calls";
import { PrismaService } from "@reintersect/database";
import { withAiTrace } from "@reintersect/effect/services";
import { Clock, Effect } from "effect";
import { invalidateSharedPublicRecap } from "#calls/publicRecapInvalidation";
import { scheduleRecapEmails } from "#calls/recapScheduling";
import { buildCallSummaryInput, callSummarySourceHandles } from "#calls/summaryInput";
import { callSummaryModel, openRouterCallSummaryGenerate } from "#calls/summaryModel";
import { summarizePreparedCall } from "#calls/summaryPipeline";
import { recordCallSummary, recordRefreshedCallSummary } from "#calls/summaryRecord";
import { callHandleCredits, summaryPeopleChanged } from "#calls/summaryRefresh";
import { loadCallSummarySource } from "#calls/summarySource";
import { loadPersistedTranscript } from "#calls/transcriptSnapshot";
import { SummarizeCallDefinition } from "#jobDefinitions/summarizeCall";
import { implementJob } from "#lib/jobs/index";
import { SearchSyncScheduler } from "#services/searchSync";

const SUMMARIZED_CALL_SELECT = {
  organizationId: true,
  teamId: true,
  processingStatus: true,
  createdBy: { select: { id: true, userId: true } },
} satisfies Prisma.CallSelect;

type SummarizedCall = Prisma.CallGetPayload<{ select: typeof SUMMARIZED_CALL_SELECT }>;

interface GenerateCallSummaryOptions {
  readonly callId: string;
  readonly call: SummarizedCall;
  readonly transcriptVersion: number;
}

const generateCallSummary = Effect.fn("call.summary.run")(function* ({
  callId,
  call,
  transcriptVersion,
}: GenerateCallSummaryOptions) {
  const source = yield* loadCallSummarySource({ callId, transcriptVersion });
  const input = buildCallSummaryInput(source);
  const prepared = prepareCallSummaryInput(input);
  const model = yield* callSummaryModel;

  yield* Effect.annotateCurrentSpan({
    "call.summary.chunk_count": prepared.chunks.length,
    "call.summary.token_estimate": prepared.tokenEstimate,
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
  const handles = callSummarySourceHandles(source);
  const handleCredits = yield* callHandleCredits({ callId, handles });

  return {
    outcome,
    stored: { handles: summaryHandleGroups(handles), handleCredits },
    model,
    durationSeconds: source.durationSeconds,
    external: prepared.external,
  };
});

const markSummaryFailed = Effect.fn("call.summary.markFailed")(function* (callId: string) {
  const db = yield* PrismaService;

  const failed = yield* db.call.updateMany({
    where: { id: callId, processingStatus: "summarizing" },
    data: { processingStatus: "failed", processingFailure: "summary" },
  });

  yield* invalidateSharedPublicRecap(callId).pipe(Effect.when(() => failed.count > 0));
});

const summarizeClaimedCall = Effect.fn("call.summary.summarizeClaimed")(function* (callId: string) {
  const db = yield* PrismaService;
  const searchSync = yield* SearchSyncScheduler;

  const call = yield* db.call.findUniqueOrThrow({
    where: { id: callId },
    select: SUMMARIZED_CALL_SELECT,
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

  yield* Effect.annotateCurrentSpan({ "call.summary.segment_count": transcript.segmentCount });

  const { outcome, stored, model, durationSeconds, external } = yield* generateCallSummary({
    callId,
    call,
    transcriptVersion: transcript.transcriptVersion,
  });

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
    summary: { ...outcome.summary, ...stored },
    chunked: outcome.chunked,
    model,
    summaryAt,
    transcript,
    durationSeconds,
    external,
  });
  yield* scheduleRecapEmails(callId).pipe(
    Effect.catchAll((error) =>
      Effect.logError("Call recap emails could not be scheduled", { callId, tag: error._tag }),
    ),
  );
});

const refreshCallSummary = Effect.fn("call.summary.refresh")(function* (callId: string) {
  const db = yield* PrismaService;

  const call = yield* db.call.findUnique({
    where: { id: callId },
    select: {
      ...SUMMARIZED_CALL_SELECT,
      speakerRevision: true,
      transcriptVersion: true,
      summaryTranscriptVersion: true,
      summary: true,
    },
  });

  if (call === null) {
    return yield* Effect.logInfo("Skipped a summary refresh for a call that is gone", { callId });
  }
  if (
    call.processingStatus !== "ready" ||
    call.summaryTranscriptVersion !== call.transcriptVersion
  ) {
    return yield* Effect.logInfo("Skipped a summary refresh for a call without a current summary", {
      callId,
      processingStatus: call.processingStatus,
    });
  }

  const changed = yield* summaryPeopleChanged({ callId, summary: call.summary });

  if (!changed) {
    return yield* Effect.logInfo(
      "Skipped a summary refresh: it already credits the current people",
      {
        callId,
        speakerRevision: call.speakerRevision,
      },
    );
  }

  const { outcome, stored, model } = yield* generateCallSummary({
    callId,
    call,
    transcriptVersion: call.transcriptVersion,
  });

  if (outcome.status === "invalid") {
    return yield* Effect.logWarning(
      "Kept the earlier call summary: the refresh failed validation",
      {
        callId,
        issueCount: outcome.issues.length,
      },
    );
  }

  yield* recordRefreshedCallSummary({
    callId,
    speakerRevision: call.speakerRevision,
    transcriptVersion: call.transcriptVersion,
    summary: { ...outcome.summary, ...stored },
    model,
  });
});

export const SummarizeCall = implementJob(SummarizeCallDefinition, {
  run: Effect.fn("SummarizeCallJob.run")(function* ({ callId, mode }) {
    yield* Effect.annotateCurrentSpan({ callId, "call.summary.refresh": mode === "refresh" });

    return yield* Effect.if(mode === "refresh", {
      onTrue: () => refreshCallSummary(callId),
      onFalse: () => summarizeClaimedCall(callId),
    });
  }),
  onFinalFailure: ({ callId, mode }) =>
    Effect.if(mode === "refresh", {
      onTrue: () =>
        Effect.logError("Refreshing a call summary failed; the earlier summary stays", { callId }),
      onFalse: () => markSummaryFailed(callId),
    }),
});
