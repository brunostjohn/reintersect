import type { CallSummaryCreator, PersistedCallTranscript } from "./types";
import { CALL_SUMMARY_PROMPT_VERSION, type CallSummary } from "@reintersect/calls";
import { PrismaService } from "@reintersect/database";
import { AnalyticsService } from "@reintersect/effect/services";
import { logAndIgnoreFailure } from "@reintersect/effect/utils";
import { Effect, Option } from "effect";
import { enqueueCallRecapReady } from "#apps/events/calls";
import { writeDmCallPhase } from "#calls/dmCallMessage";
import { invalidateSharedPublicRecap } from "#calls/publicRecapInvalidation";
import { rewriteCallDebrief, scheduleCallReruns } from "#calls/summaryRefresh";
import { scheduleCallTopics } from "#circleChat/callTopics/schedule";
import { scheduleMeetingSteps } from "#circleChat/proactive/meetingSteps";
import { schedulePromiseExtraction } from "#dmExtras/schedule";
import { Notifications } from "#exports/services/notifications";
import { memoryEnabled } from "#memory/flag";
import { MemoryScheduling } from "#memory/scheduling";
import { SearchSyncScheduler } from "#services/searchSync";

const SECONDS_PER_TENTH_MINUTE = 6;

interface RecordCallSummaryOptions {
  readonly callId: string;
  readonly organizationId: string;
  readonly teamId: string | null;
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
  const stored = yield* db.$transaction(
    db.call
      .updateMany({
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
      })
      .pipe(
        Effect.tap(({ count }) =>
          enqueueCallRecapReady({ callId, transcriptVersion, summary }).pipe(
            Effect.when(() => count > 0 && teamId !== null),
          ),
        ),
      ),
  );

  if (stored.count === 0) {
    return yield* Effect.logInfo("Discarded a call summary for a superseded transcript", {
      callId,
      transcriptVersion,
    });
  }

  yield* schedulePromiseExtraction({ source: "call", callId, transcriptVersion });
  yield* invalidateSharedPublicRecap(callId);

  yield* Option.match(Option.fromNullable(teamId), {
    onNone: () => writeDmCallPhase({ callId, phase: "recap" }),
    onSome: () =>
      notify("call-summary-ready", {
        payload: { callId },
        idempotencyKey: `${callId}:${transcriptVersion}`,
      }),
  });

  yield* analytics
    .forSubject({
      memberId: creator.id,
      orgId: organizationId,
      userId: creator.userId,
      circleId: teamId ?? undefined,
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

  yield* Effect.transposeMapOption(Option.fromNullable(teamId), (circleId) =>
    Effect.all(
      [
        memoryScheduling
          .scheduleCallMirror({ callId, transcriptVersion })
          .pipe(Effect.whenEffect(memoryEnabled({ organizationId, userId: creator.userId }))),
        searchSync.scheduleCallTranscriptSync({ callId, transcriptVersion }),
        scheduleCallTopics({ teamId: circleId, callId, transcriptVersion }),
        scheduleMeetingSteps({ callId, revision: `t${transcriptVersion}`, summary }).pipe(
          logAndIgnoreFailure({ label: "Couldn't schedule the meeting's next step follow-ups" }),
        ),
      ],
      { discard: true },
    ),
  );
});

interface RecordRefreshedCallSummaryOptions {
  readonly callId: string;
  readonly speakerRevision: number;
  readonly transcriptVersion: number;
  readonly summary: CallSummary;
  readonly model: string;
}

export const recordRefreshedCallSummary = Effect.fn("call.summary.recordRefresh")(function* ({
  callId,
  speakerRevision,
  transcriptVersion,
  summary,
  model,
}: RecordRefreshedCallSummaryOptions) {
  const db = yield* PrismaService;
  const searchSync = yield* SearchSyncScheduler;

  const stored = yield* db.call.updateMany({
    where: {
      id: callId,
      processingStatus: "ready",
      transcriptVersion,
      summaryTranscriptVersion: transcriptVersion,
      speakerRevision,
    },
    data: { summary, summaryPromptVersion: CALL_SUMMARY_PROMPT_VERSION, summaryModel: model },
  });

  if (stored.count === 0) {
    return yield* Effect.logInfo("Discarded a refreshed call summary a newer change superseded", {
      callId,
      speakerRevision,
    });
  }

  yield* invalidateSharedPublicRecap(callId);
  yield* searchSync.scheduleCallTranscriptSync({ callId, transcriptVersion });
  yield* scheduleCallReruns({ callId, transcriptVersion, speakerRevision });
  yield* rewriteCallDebrief({ callId, transcriptVersion, speakerRevision });

  const call = yield* db.call.findUnique({ where: { id: callId }, select: { teamId: true } });
  const inCircle = Option.isSome(
    Option.flatMapNullable(Option.fromNullable(call), ({ teamId }) => teamId),
  );

  yield* scheduleMeetingSteps({
    callId,
    revision: `t${transcriptVersion}-s${speakerRevision}`,
    summary,
  }).pipe(
    Effect.when(() => inCircle),
    logAndIgnoreFailure({ label: "Couldn't schedule the meeting's next step follow-ups" }),
  );
});
