import { PrismaService } from "@reintersect/database";
import { Array, Clock, Duration, Effect } from "effect";
import { BackgroundJobs } from "#exports/services/backgroundJobs";
import { TRANSCRIBE_VOICE_MEMO_JOB_OPTIONS, transcribeVoiceMemoKey } from "#exports/voiceMemos";
import { failVoiceMemo } from "./transcribe.ts";

export const VOICE_MEMO_PENDING_GRACE = Duration.minutes(10);

export const VOICE_MEMO_TRANSCRIBING_GRACE = Duration.minutes(30);

export const VOICE_MEMO_ATTEMPTS_MAX = 3;

const VOICE_MEMO_SWEEP_LIMIT = 200;

const VOICE_MEMO_SWEEP_BUCKET = Duration.hours(1);

export interface SweepVoiceMemoKeyOptions {
  readonly memoId: string;
  readonly attempt: number;
  readonly nowMs: number;
}

export const sweepVoiceMemoKey = ({ memoId, attempt, nowMs }: SweepVoiceMemoKeyOptions) =>
  `${transcribeVoiceMemoKey(memoId, attempt)}:sweep-${Math.floor(nowMs / Duration.toMillis(VOICE_MEMO_SWEEP_BUCKET))}`;

interface StaleMemo {
  readonly id: string;
  readonly attempt: number;
}

const resumeTranscribing = Effect.fn("voiceMemos.sweep.resume")(function* ({
  id,
  attempt,
}: StaleMemo) {
  const db = yield* PrismaService;
  const schedule = yield* BackgroundJobs;

  const claimed = yield* db.voiceMemo.updateMany({
    where: { id, status: "transcribing", attempt },
    data: { attempt: { increment: 1 } },
  });

  if (claimed.count === 0) return;

  yield* schedule("transcribe-voice-memo", {
    payload: { memoId: id },
    idempotencyKey: transcribeVoiceMemoKey(id, attempt + 1),
    ...TRANSCRIBE_VOICE_MEMO_JOB_OPTIONS,
  });
});

export const sweepPendingVoiceMemos = Effect.gen(function* () {
  const db = yield* PrismaService;
  const schedule = yield* BackgroundJobs;

  const nowMs = yield* Clock.currentTimeMillis;
  const staleBefore = (grace: Duration.Duration) => new Date(nowMs - Duration.toMillis(grace));
  const stalled = yield* db.voiceMemo.findMany({
    where: { status: "pending", updatedAt: { lt: staleBefore(VOICE_MEMO_PENDING_GRACE) } },
    orderBy: [{ updatedAt: "asc" }, { id: "asc" }],
    take: VOICE_MEMO_SWEEP_LIMIT,
    select: { id: true, attempt: true },
  });
  const stuck = yield* db.voiceMemo.findMany({
    where: {
      status: "transcribing",
      updatedAt: { lt: staleBefore(VOICE_MEMO_TRANSCRIBING_GRACE) },
    },
    orderBy: [{ updatedAt: "asc" }, { id: "asc" }],
    take: VOICE_MEMO_SWEEP_LIMIT,
    select: { id: true, attempt: true },
  });
  const [exhausted, resumable] = Array.partition(
    stuck,
    ({ attempt }) => attempt + 1 < VOICE_MEMO_ATTEMPTS_MAX,
  );

  yield* Effect.forEach(
    stalled,
    ({ id, attempt }) =>
      schedule("transcribe-voice-memo", {
        payload: { memoId: id },
        idempotencyKey: sweepVoiceMemoKey({ memoId: id, attempt, nowMs }),
        ...TRANSCRIBE_VOICE_MEMO_JOB_OPTIONS,
      }),
    { discard: true },
  );
  yield* Effect.forEach(resumable, resumeTranscribing, { discard: true });
  yield* Effect.forEach(exhausted, ({ id }) => failVoiceMemo({ memoId: id, reason: "internal" }), {
    discard: true,
  });
  yield* Effect.annotateCurrentSpan({
    "voice_memo.swept": stalled.length,
    "voice_memo.resumed": resumable.length,
    "voice_memo.given_up": exhausted.length,
  });
});
