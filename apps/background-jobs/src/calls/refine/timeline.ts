import type { DiarizationSegment } from "@reintersect/effect/services";
import type { TimedSpeakerSpan } from "@reintersect/voice";
import type { AudioSpan, TimedSpan } from "./types.ts";
import { Array, Option, pipe } from "effect";

export const PCM_SAMPLES_PER_MS = 16;

export interface SpooledChunk {
  readonly callStartMs: number;
  readonly samples: number;
}

export const audioSpans = (chunks: ReadonlyArray<SpooledChunk>) =>
  Array.zipWith(
    chunks,
    Array.scan(chunks, 0, (offset, { samples }) => offset + samples / PCM_SAMPLES_PER_MS),
    ({ callStartMs, samples }, wavStartMs): AudioSpan => ({
      wavStartMs,
      callStartMs,
      durationMs: samples / PCM_SAMPLES_PER_MS,
    }),
  );

const wavEndMs = (span: AudioSpan) => span.wavStartMs + span.durationMs;

const callEndMs = (span: AudioSpan) => span.callStartMs + span.durationMs;

export interface ToCallSpansOptions {
  readonly segments: ReadonlyArray<DiarizationSegment>;
  readonly spans: ReadonlyArray<AudioSpan>;
}

export const toCallSpans = ({ segments, spans }: ToCallSpansOptions) =>
  Array.flatMap(segments, (segment) =>
    Array.filterMap(spans, (span) => {
      const startMs = Math.max(segment.startMs, span.wavStartMs);
      const endMs = Math.min(segment.endMs, wavEndMs(span));

      return Option.liftPredicate(
        {
          speaker: segment.speaker,
          startMs: span.callStartMs + startMs - span.wavStartMs,
          endMs: span.callStartMs + endMs - span.wavStartMs,
        } satisfies TimedSpeakerSpan,
        () => endMs > startMs,
      );
    }),
  );

export interface ToCallMsOptions {
  readonly spans: ReadonlyArray<AudioSpan>;
  readonly wavMs: number;
}

export const toCallMs = ({ spans, wavMs }: ToCallMsOptions) =>
  pipe(
    Array.findLast(spans, (span) => span.wavStartMs <= wavMs),
    Option.map((span) => span.callStartMs + Math.min(wavMs, wavEndMs(span)) - span.wavStartMs),
    Option.getOrElse(() => wavMs),
  );

export interface CoversOptions {
  readonly spans: ReadonlyArray<AudioSpan>;
  readonly segment: TimedSpan;
}

export const coversSegment = ({ spans, segment }: CoversOptions) => {
  const midpointMs = (segment.startMs + segment.endMs) / 2;

  return Array.some(
    spans,
    (span) => span.callStartMs <= midpointMs && midpointMs < callEndMs(span),
  );
};

export interface SlicePcmOptions {
  readonly pcm: Int16Array;
  readonly startMs: number;
  readonly endMs: number;
}

export const slicePcm = ({ pcm, startMs, endMs }: SlicePcmOptions) =>
  pcm.subarray(
    Math.max(0, Math.round(startMs * PCM_SAMPLES_PER_MS)),
    Math.min(pcm.length, Math.round(endMs * PCM_SAMPLES_PER_MS)),
  );
