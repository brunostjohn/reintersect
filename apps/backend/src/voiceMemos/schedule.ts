import type { VoiceMemoSurface } from "@reintersect/effect/services";
import type { SessionCtx } from "@reintersect/zero/helpers";
import type { RecordedVoiceMemo } from "./types.ts";
import {
  BackgroundJobs,
  TRANSCRIBE_VOICE_MEMO_JOB_OPTIONS,
  transcribeVoiceMemoKey,
} from "@reintersect/background-jobs";
import { AnalyticsService, SpeakerDiarization } from "@reintersect/effect/services";
import { durationBucket } from "@reintersect/effect/videos";
import { Array, Effect, Option } from "effect";

export interface ScheduleVoiceMemosOptions {
  readonly ctx: SessionCtx;
  readonly surface: VoiceMemoSurface;
  readonly circleId: string | null;
  readonly memos: ReadonlyArray<RecordedVoiceMemo>;
}

export const scheduleVoiceMemos = Effect.fn("voiceMemos.schedule")(function* ({
  ctx,
  surface,
  circleId,
  memos,
}: ScheduleVoiceMemosOptions) {
  const schedule = yield* BackgroundJobs;
  const analytics = yield* AnalyticsService;
  const diarization = yield* Effect.serviceOption(SpeakerDiarization);

  if (!Array.isNonEmptyReadonlyArray(memos)) return;

  const session = analytics.sessionFromCtx(ctx, circleId === null ? {} : { circleId });

  yield* Effect.transposeMapOption(diarization, ({ warm }) => Effect.forkDaemon(warm));
  yield* Effect.forEach(
    memos,
    ({ id }) =>
      schedule("transcribe-voice-memo", {
        payload: { memoId: id },
        idempotencyKey: transcribeVoiceMemoKey(id, 0),
        ...TRANSCRIBE_VOICE_MEMO_JOB_OPTIONS,
      }),
    { discard: true },
  );
  yield* Effect.forEach(
    memos,
    ({ id, durationMs }) =>
      session.capture("voice_memo_sent", {
        memo_id: id,
        memo_surface: surface,
        duration_bucket: durationBucket(durationMs),
        $insert_id: `voice_memo_sent:${id}`,
      }),
    { discard: true },
  );
  yield* Effect.annotateCurrentSpan({
    "voice_memo.count": memos.length,
    "voice_memo.warmed": Option.isSome(diarization),
  });
});
