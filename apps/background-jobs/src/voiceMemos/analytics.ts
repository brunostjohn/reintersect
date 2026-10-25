import type { VoiceMemoFailureReason, VoiceMemoLatencyBucket } from "@reintersect/effect/services";
import type { LoadedVoiceMemo } from "./load.ts";
import { AnalyticsService } from "@reintersect/effect/services";
import { Array, Clock, Duration, Effect, Option, pipe } from "effect";

const LATENCY_BUCKETS: ReadonlyArray<readonly [number, VoiceMemoLatencyBucket]> = [
  [Duration.toMillis(Duration.seconds(30)), "lt_30s"],
  [Duration.toMillis(Duration.minutes(1)), "30s_1m"],
  [Duration.toMillis(Duration.minutes(2)), "1m_2m"],
  [Duration.toMillis(Duration.minutes(5)), "2m_5m"],
];

const latencyBucket = (latencyMs: number) =>
  pipe(
    Array.findFirst(LATENCY_BUCKETS, ([upperMs]) => latencyMs < upperMs),
    Option.map(([, bucket]) => bucket),
    Option.getOrElse((): VoiceMemoLatencyBucket => "gte_5m"),
  );

const senderSession = Effect.fn("voiceMemos.analytics.session")(function* (memo: LoadedVoiceMemo) {
  const analytics = yield* AnalyticsService;

  return analytics.forSubject({
    memberId: memo.senderMemberId,
    userId: memo.sender.userId,
    orgId: memo.organizationId,
    ...(memo.teamId === null ? {} : { circleId: memo.teamId }),
  });
});

export interface CaptureTranscribedOptions {
  readonly memo: LoadedVoiceMemo;
  readonly voices: number;
  readonly identified: number;
}

export const captureTranscribed = Effect.fn("voiceMemos.analytics.transcribed")(function* ({
  memo,
  voices,
  identified,
}: CaptureTranscribedOptions) {
  const nowMs = yield* Clock.currentTimeMillis;

  const session = yield* senderSession(memo);

  yield* session.capture("voice_memo_transcribed", {
    memo_id: memo.id,
    latency_bucket: latencyBucket(nowMs - memo.createdAt.getTime()),
    voices,
    identified,
    $insert_id: `voice_memo_transcribed:${memo.id}:${memo.transcriptRevision + 1}`,
  });
});

export interface CaptureFailedOptions {
  readonly memo: LoadedVoiceMemo;
  readonly reason: VoiceMemoFailureReason;
}

export const captureFailed = Effect.fn("voiceMemos.analytics.failed")(function* ({
  memo,
  reason,
}: CaptureFailedOptions) {
  const session = yield* senderSession(memo);

  yield* session.capture("voice_memo_transcription_failed", {
    memo_id: memo.id,
    reason,
    $insert_id: `voice_memo_transcription_failed:${memo.id}:${memo.attempt}`,
  });
});
