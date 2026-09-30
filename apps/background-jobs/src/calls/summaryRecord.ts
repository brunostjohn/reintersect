import type { CallSummaryCreator, PersistedCallTranscript } from "./types";
import { CALL_SUMMARY_PROMPT_VERSION, type CallSummary } from "@reintersect/calls";
import { PrismaService } from "@reintersect/database";
import { AnalyticsService } from "@reintersect/effect/services";
import { Effect } from "effect";
import { invalidateSharedPublicRecap } from "#calls/publicRecapInvalidation";
import { Notifications } from "#exports/services/notifications";
import { memoryEnabled } from "#memory/flag";
import { MemoryScheduling } from "#memory/scheduling";
import { SearchSyncScheduler } from "#services/searchSync";

const SECONDS_PER_TENTH_MINUTE = 6;

interface RecordCallSummaryOptions {
  readonly callId: string;
  readonly organizationId: string;
  readonly teamId: string;
  readonly creator: CallSummaryCreator;
  readonly summary: CallSummary;
  readonly chunked: boolean;
  readonly model: string;
  readonly summaryAt: number;
  readonly transcript: PersistedCallTranscript;
  readonly durationSeconds: number;
  readonly external: boolean;
}

export const recordCallSummary = Effect.fn("call.summary.record")(function* ({
  callId,
  organizationId,
  teamId,
  creator,
  summary,
  chunked,
  model,
  summaryAt,
  transcript,
  durationSeconds,
  external,
}: RecordCallSummaryOptions) {
  const db = yield* PrismaService;
  const notify = yield* Notifications;
  const memoryScheduling = yield* MemoryScheduling;
  const analytics = yield* AnalyticsService;
  const searchSync = yield* SearchSyncScheduler;

  const { transcriptVersion } = transcript;
  const stored = yield* db.call.updateMany({
    where: { id: callId, processingStatus: "summarizing", transcriptVersion },
    data: {
      summary,
      summaryPromptVersion: CALL_SUMMARY_PROMPT_VERSION,
      summaryTranscriptVersion: transcriptVersion,
      summaryModel: model,
      summaryAt: new Date(summaryAt),
      processingStatus: "ready",
      processingFailure: null,
    },
  });

  if (stored.count === 0) {
    return yield* Effect.logInfo("Discarded a call summary for a superseded transcript", {
      callId,
      transcriptVersion,
    });
  }

  yield* invalidateSharedPublicRecap(callId);

  yield* notify("call-summary-ready", {
    payload: { callId },
    idempotencyKey: `${callId}:${transcriptVersion}`,
  });

  yield* analytics
    .forSubject({
      memberId: creator.id,
      orgId: organizationId,
      userId: creator.userId,
      circleId: teamId,
    })
    .capture("call_summary_ready", {
      call_id: callId,
      transcript_minutes: Math.round(durationSeconds / SECONDS_PER_TENTH_MINUTE) / 10,
      segment_count: transcript.segmentCount,
      chunked,
      degraded: transcript.degraded,
      primary_purpose: summary.purposes[0],
      topic_count: summary.topics.length,
      external,
    });

  yield* memoryScheduling
    .scheduleCallMirror({ callId, transcriptVersion })
    .pipe(Effect.whenEffect(memoryEnabled({ organizationId, userId: creator.userId })));
  yield* searchSync.scheduleCallTranscriptSync({ callId, transcriptVersion });
});
