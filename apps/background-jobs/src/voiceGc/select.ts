import { CALL_LIVE_EVAL_TTL, callLiveBufferKey, callLiveEvalKey } from "@reintersect/effect/calls";
import { parseStoredVoiceClipKey } from "@reintersect/effect/services";
import { Array, Duration, Option, pipe } from "effect";

export const VOICE_GC_BATCH = 500;

export const VOICE_GC_BUFFER_KEYS_MAX = 5000;

const VOICE_GC_CLIP_KEYS_MAX = 20_000;

export const VOICE_GC_CAPS_WINDOW = Duration.hours(24);

export const VOICE_GC_UNLABELED_CLIP_AGE = Duration.days(30);

const VOICE_GC_BUFFER_AGE = Duration.hours(2);

const VOICE_GC_EVAL_AGE = CALL_LIVE_EVAL_TTL;

const VOICE_GC_ORPHAN_CLIP_AGE = Duration.hours(1);

export const VOICE_GC_VOICEPRINT_AGE = Duration.days(548);

export interface CallSpool {
  readonly prefixes: ReadonlyArray<string>;
  readonly age: Duration.Duration;
  readonly indexKey: (callId: string) => string;
}

export const ROOM_SPOOL: CallSpool = {
  prefixes: ["voice/buffers/", "voice/refine/"],
  age: VOICE_GC_BUFFER_AGE,
  indexKey: callLiveBufferKey,
};

export const EVAL_SPOOL: CallSpool = {
  prefixes: ["voice/eval/"],
  age: VOICE_GC_EVAL_AGE,
  indexKey: callLiveEvalKey,
};

export const spooledCallId = (spool: CallSpool, key: string) =>
  pipe(
    Array.findFirst(spool.prefixes, (prefix) => key.startsWith(prefix)),
    Option.flatMap((prefix) => Array.head(key.slice(prefix.length).split("/"))),
    Option.filter((callId) => callId !== ""),
  );

export interface SpooledCall {
  readonly id: string;
  readonly status: string;
  readonly endedAt: Date | null;
}

export interface StaleSpoolOptions {
  readonly spool: CallSpool;
  readonly keys: ReadonlyArray<string>;
  readonly calls: ReadonlyArray<SpooledCall>;
  readonly nowMs: number;
}

export const staleSpoolKeys = ({ spool, keys, calls, nowMs }: StaleSpoolOptions) => {
  const cutoffMs = nowMs - Duration.toMillis(spool.age);
  const keep = (callId: string) =>
    Option.exists(
      Array.findFirst(calls, ({ id }) => id === callId),
      ({ status, endedAt }) =>
        status === "live" || (endedAt !== null && endedAt.getTime() > cutoffMs),
    );

  return Array.filter(keys, (key) =>
    Option.match(spooledCallId(spool, key), {
      onNone: () => false,
      onSome: (callId) => !keep(callId),
    }),
  );
};

export interface OrphanCandidateOptions {
  readonly keys: ReadonlyArray<string>;
  readonly nowMs: number;
}

export const orphanCandidateClips = ({ keys, nowMs }: OrphanCandidateOptions) => {
  const cutoffMs = nowMs - Duration.toMillis(VOICE_GC_ORPHAN_CLIP_AGE);

  return pipe(
    keys,
    Array.filterMap(parseStoredVoiceClipKey),
    Array.filter(({ createdAtMs }) => createdAtMs <= cutoffMs),
    Array.take(VOICE_GC_CLIP_KEYS_MAX),
  );
};
