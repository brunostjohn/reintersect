import type { TimedFrame } from "./voiceTypes";
import { Array, Option, pipe } from "effect";

export const PCM_SAMPLES_PER_MS = 16;

export interface PcmRing {
  readonly frames: ReadonlyArray<TimedFrame>;
}

export const EMPTY_PCM_RING: PcmRing = { frames: [] };

export const frameEndMs = (frame: TimedFrame) => frame.atMs + frame.pcm.length / PCM_SAMPLES_PER_MS;

export interface AppendPcmOptions {
  readonly ring: PcmRing;
  readonly frame: TimedFrame;
  readonly keepMs: number;
}

export const appendPcm = ({ ring, frame, keepMs }: AppendPcmOptions): PcmRing => ({
  frames: Array.filter(
    Array.append(ring.frames, frame),
    (kept) => frameEndMs(kept) >= frameEndMs(frame) - keepMs,
  ),
});

export const concatPcm = (parts: ReadonlyArray<Int16Array>) => {
  const merged = new Int16Array(Array.reduce(parts, 0, (total, part) => total + part.length));

  Array.reduce(parts, 0, (offset, part) => {
    merged.set(part, offset);
    return offset + part.length;
  });

  return merged;
};

export interface SlicePcmOptions {
  readonly ring: PcmRing;
  readonly startMs: number;
  readonly endMs: number;
}

const sampleAt = (frame: TimedFrame, ms: number) =>
  Math.min(frame.pcm.length, Math.max(0, Math.round((ms - frame.atMs) * PCM_SAMPLES_PER_MS)));

export const slicePcm = ({ ring, startMs, endMs }: SlicePcmOptions) =>
  Array.match(
    Array.filter(ring.frames, (frame) => frame.atMs < endMs && frameEndMs(frame) > startMs),
    {
      onEmpty: () => Option.none(),
      onNonEmpty: (covering) =>
        pipe(
          Option.liftPredicate(
            covering,
            (frames) =>
              Array.headNonEmpty(frames).atMs <= startMs &&
              frameEndMs(Array.lastNonEmpty(frames)) >= endMs,
          ),
          Option.map((frames) =>
            concatPcm(
              Array.map(frames, (frame) =>
                frame.pcm.subarray(sampleAt(frame, startMs), sampleAt(frame, endMs)),
              ),
            ),
          ),
        ),
    },
  );
