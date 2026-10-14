import { PrismaService } from "@reintersect/database";
import { AnalyticsService } from "@reintersect/effect/services";
import { Effect } from "effect";
import { callDegradation, listenCoverage } from "#calls/live/coverage";
import { callsLiveEnabled } from "#calls/live/flag";
import { callListenerLease } from "#calls/live/lease";
import { invalidateSharedPublicRecap } from "#calls/publicRecapInvalidation";
import { CallScheduling } from "#calls/scheduling";
import { SearchSyncScheduler } from "#services/searchSync";

interface ReportNeverListenedOptions {
  readonly callId: string;
  readonly organizationId: string;
  readonly teamId: string | null;
  readonly createdBy: { readonly id: string; readonly userId: string };
}

const reportNeverListened = Effect.fn("call.maybeSummarize.reportNeverListened")(function* ({
  callId,
  organizationId,
  teamId,
  createdBy,
}: ReportNeverListenedOptions) {
  const analytics = yield* AnalyticsService;

  yield* analytics
    .forSubject({
      memberId: createdBy.id,
      orgId: organizationId,
      userId: createdBy.userId,
      circleId: teamId ?? undefined,
    })
    .capture("call_transcript_failed", { call_id: callId, category: "listener" });
});

export interface MaybeSummarizeCallOptions {
  readonly callId: string;
}

export const maybeSummarizeCall = Effect.fn("call.maybeSummarize")(function* ({
  callId,
}: MaybeSummarizeCallOptions) {
  const db = yield* PrismaService;
  const scheduling = yield* CallScheduling;
  const searchSync = yield* SearchSyncScheduler;

  const call = yield* db.call.findUnique({
    where: { id: callId },
    select: {
      organizationId: true,
      teamId: true,
      status: true,
      startedAt: true,
      endedAt: true,
      transcriptVersion: true,
      processingAttempt: true,
      createdBy: { select: { id: true, userId: true } },
      listenSessions: { select: { startedAt: true, endedAt: true, pausedMs: true } },
      offRecordPeriods: { select: { startedAt: true, endedAt: true } },
    },
  });

  if (call === null || call.status !== "ended") return "waiting" as const;

  const lease = yield* callListenerLease(callId);

  if (yield* lease.isLocked) return "waiting" as const;

  const segmentCount = yield* db.callTranscriptSegment.count({
    where: { callId, transcriptVersion: call.transcriptVersion },
  });
  const coverage = listenCoverage({
    startedAt: call.startedAt,
    endedAt: call.endedAt,
    sessions: call.listenSessions,
    offRecord: call.offRecordPeriods,
  });
  const neverListened = coverage.sessionCount === 0;
  const listenerExpected =
    !neverListened ||
    (yield* callsLiveEnabled({
      organizationId: call.organizationId,
      userId: call.createdBy.userId,
    }));
  const degradation = callDegradation({ coverage, listenerExpected });

  yield* Effect.annotateCurrentSpan({
    "call.segment_count": segmentCount,
    "call.listen_session_count": coverage.sessionCount,
    "call.uncovered_ms": coverage.uncoveredMs,
  });

  if (segmentCount === 0) {
    const skipped = yield* db.call.updateMany({
      where: { id: callId, processingStatus: "transcribing" },
      data: { processingStatus: "skipped", ...degradation },
    });

    yield* reportNeverListened({
      callId,
      organizationId: call.organizationId,
      teamId: call.teamId,
      createdBy: call.createdBy,
    }).pipe(Effect.when(() => skipped.count > 0 && neverListened && listenerExpected));
    yield* invalidateSharedPublicRecap(callId).pipe(Effect.when(() => skipped.count > 0));
    yield* searchSync
      .scheduleCallTranscriptSync({ callId, transcriptVersion: call.transcriptVersion })
      .pipe(Effect.when(() => skipped.count > 0));

    return "skipped" as const;
  }

  const claimed = yield* db.call.updateMany({
    where: { id: callId, processingStatus: "transcribing" },
    data: { processingStatus: "summarizing", ...degradation },
  });

  if (claimed.count === 0) return "lost" as const;

  yield* invalidateSharedPublicRecap(callId);

  yield* scheduling
    .scheduleSummarize({
      callId,
      transcriptVersion: call.transcriptVersion,
      processingAttempt: call.processingAttempt,
    })
    .pipe(
      Effect.tapError(() =>
        db.call
          .updateMany({
            where: { id: callId, processingStatus: "summarizing" },
            data: { processingStatus: "transcribing" },
          })
          .pipe(Effect.zipRight(invalidateSharedPublicRecap(callId))),
      ),
    );

  return "claimed" as const;
});
