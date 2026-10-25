import type { CallSummary } from "@reintersect/calls";
import { sameHandleCredits, summaryHandleCredits } from "@reintersect/calls";
import { PrismaService } from "@reintersect/database";
import { Array, Duration, Effect, Option, pipe, Record } from "effect";
import {
  CALL_DEBRIEF_JOB_ID,
  CALL_DEBRIEF_JOB_OPTIONS,
  callDebriefJobKey,
} from "#calls/debrief/constants";
import { SUMMARIZE_CALL_JOB_OPTIONS } from "#calls/scheduling";
import { CALL_PROMISES_JOB, DM_EXTRAS_JOB_OPTIONS } from "#dmExtras/constants";
import { BackgroundJobs } from "#exports/services/backgroundJobs";
import {
  MEMORY_EXTRACTION_DELAY_MS,
  MEMORY_EXTRACTION_JOB_OPTIONS,
  memoryCallExtractionKey,
  memoryCallMirrorKey,
  memoryDeduplication,
} from "#memory/scheduling";

export const SUMMARY_REFRESH_QUIET = Duration.minutes(2);

export interface CallHandleCreditsOptions {
  readonly callId: string;
  readonly handles: ReadonlyMap<string, string>;
}

export const callHandleCredits = Effect.fn("calls.summary.handleCredits")(function* ({
  callId,
  handles,
}: CallHandleCreditsOptions) {
  const db = yield* PrismaService;

  const participants = yield* db.callParticipant.findMany({
    where: { callId },
    select: {
      id: true,
      memberId: true,
      personId: true,
      person: { select: { mergedIntoId: true } },
    },
  });

  return summaryHandleCredits({
    handles,
    participants: Array.map(participants, ({ id, memberId, personId, person }) => ({
      id,
      memberId,
      personRootId: person?.mergedIntoId ?? personId,
    })),
  });
});

export interface SummaryPeopleChangedOptions {
  readonly callId: string;
  readonly summary: CallSummary | null;
}

export const summaryPeopleChanged = Effect.fn("calls.summary.peopleChanged")(function* ({
  callId,
  summary,
}: SummaryPeopleChangedOptions) {
  const stored = pipe(
    Option.fromNullable(summary),
    Option.flatMap(({ handles, handleCredits }) =>
      Option.all({
        handles: Option.fromNullable(handles),
        credits: Option.fromNullable(handleCredits),
      }),
    ),
  );

  if (Option.isNone(stored)) return false;

  const current = yield* callHandleCredits({
    callId,
    handles: new Map(
      Array.flatMap(Record.toEntries(stored.value.handles), ([handle, participantIds]) =>
        Array.map(participantIds, (participantId) => [participantId, handle] as const),
      ),
    ),
  });

  return !sameHandleCredits(stored.value.credits, current);
});

export interface CallRevisionOptions {
  readonly callId: string;
  readonly speakerRevision: number;
}

export const scheduleSummaryRefresh = Effect.fn("calls.summary.scheduleRefresh")(function* (
  callId: string,
) {
  const schedule = yield* BackgroundJobs;

  const quietMs = Duration.toMillis(SUMMARY_REFRESH_QUIET);

  yield* schedule("summarize-call", {
    payload: { callId, mode: "refresh" },
    ...SUMMARIZE_CALL_JOB_OPTIONS,
    delay: quietMs,
    deduplication: memoryDeduplication(`refresh:${callId}`, quietMs),
  });
});

export interface CallRerunOptions extends CallRevisionOptions {
  readonly transcriptVersion: number;
}

export const scheduleCallReruns = Effect.fn("calls.summary.scheduleReruns")(function* ({
  callId,
  transcriptVersion,
  speakerRevision,
}: CallRerunOptions) {
  const schedule = yield* BackgroundJobs;

  const transcript = { callId, transcriptVersion };
  const rerun = `speakers-${speakerRevision}`;

  yield* schedule("mirror-call-memory", {
    payload: transcript,
    ...MEMORY_EXTRACTION_JOB_OPTIONS,
    idempotencyKey: `${memoryCallMirrorKey(transcript)}:${rerun}`,
    removeOnFail: true,
  });
  yield* schedule("extract-call-memories", {
    payload: transcript,
    ...MEMORY_EXTRACTION_JOB_OPTIONS,
    delay: MEMORY_EXTRACTION_DELAY_MS,
    idempotencyKey: `${memoryCallExtractionKey(transcript)}:${rerun}`,
    removeOnFail: true,
  });
  yield* schedule(CALL_PROMISES_JOB, {
    payload: transcript,
    idempotencyKey: `${callId}-${transcriptVersion}-${rerun}`,
    ...DM_EXTRAS_JOB_OPTIONS,
  });
});

export const rewriteCallDebrief = Effect.fn("calls.summary.rewriteDebrief")(function* ({
  callId,
  transcriptVersion,
  speakerRevision,
}: CallRerunOptions) {
  const db = yield* PrismaService;
  const schedule = yield* BackgroundJobs;

  yield* db.callDebrief.deleteMany({ where: { callId } });
  yield* schedule(CALL_DEBRIEF_JOB_ID, {
    payload: { callId },
    ...CALL_DEBRIEF_JOB_OPTIONS,
    delay: MEMORY_EXTRACTION_DELAY_MS,
    idempotencyKey: `${callDebriefJobKey(callId, transcriptVersion)}:speakers-${speakerRevision}`,
  });
});
