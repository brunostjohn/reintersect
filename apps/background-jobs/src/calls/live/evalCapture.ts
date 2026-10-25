import type { PcmSpool, TimedFrame } from "./voiceTypes";
import { CALL_LIVE_EVAL_TTL, callEvalObjectKey, callLiveEvalKey } from "@reintersect/effect/calls";
import { Array, Config, Effect, HashSet, Stream } from "effect";
import { makePcmSpool } from "./roomBuffer";

const EVAL_CAPTURE_CHUNK_MS = 60_000;

const VoiceEvalCaptureOrgIdsConfig = Config.array(
  Config.string(),
  "VOICE_EVAL_CAPTURE_ORG_IDS",
).pipe(
  Config.withDefault([]),
  Config.map((ids) =>
    HashSet.fromIterable(
      Array.filter(
        Array.map(ids, (id) => id.trim()),
        (id) => id !== "",
      ),
    ),
  ),
);

export const evalCaptureEnabledFor = (organizationId: string) =>
  VoiceEvalCaptureOrgIdsConfig.pipe(
    Effect.map(HashSet.has(organizationId)),
    Effect.tapError((error) =>
      Effect.logWarning("Could not read VOICE_EVAL_CAPTURE_ORG_IDS, so eval capture stays off", {
        error,
      }),
    ),
    Effect.orElseSucceed(() => false),
  );

export interface EvalSpoolOptions {
  readonly callId: string;
  readonly participantIdentity: string;
  readonly trackSid: string;
}

export const makeEvalSpool = ({ callId, participantIdentity, trackSid }: EvalSpoolOptions) =>
  makePcmSpool({
    indexKey: callLiveEvalKey(callId),
    indexTtl: CALL_LIVE_EVAL_TTL,
    chunkMs: EVAL_CAPTURE_CHUNK_MS,
    objectKey: ({ chunk, startMs, endMs }) =>
      callEvalObjectKey({ callId, participantIdentity, chunk, startMs, endMs }),
    fields: { participantIdentity, trackSid },
    failure: "Could not spool a voice eval chunk",
  }).pipe(Effect.withSpan("calls.live.evalSpool"));

export interface SpoolAudioOptions {
  readonly audio: Stream.Stream<TimedFrame>;
  readonly spool: Pick<PcmSpool, "write">;
}

export const spoolAudio = ({ audio, spool }: SpoolAudioOptions) =>
  audio.pipe(Stream.tap(spool.write));
