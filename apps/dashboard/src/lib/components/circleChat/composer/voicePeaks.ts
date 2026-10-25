import { Array, Effect, Schema } from "effect";

export const VOICE_PEAK_COUNT = 64;

const PEAK_PRECISION = 1000;

const DECODE_SAMPLE_RATE = 8000;

const MS_PER_SECOND = 1000;

export class VoiceDecodeError extends Schema.TaggedError<VoiceDecodeError>()(
  "VoiceDecodeError",
  {},
) {}

const rounded = (value: number) => Math.round(value * PEAK_PRECISION) / PEAK_PRECISION;

export const peaksFromSamples = (samples: Float32Array, count = VOICE_PEAK_COUNT) => {
  const buckets = Math.min(count, samples.length);
  if (buckets < 1) return [];

  const raw = Array.makeBy(buckets, (bucket) => {
    const start = Math.floor((bucket * samples.length) / buckets);
    const end = Math.max(start + 1, Math.floor(((bucket + 1) * samples.length) / buckets));

    return samples
      .subarray(start, end)
      .reduce((peak, sample) => Math.max(peak, Math.abs(sample)), 0);
  });
  const loudest = Math.max(0, ...raw);

  return Array.map(raw, (peak) => (loudest > 0 ? rounded(peak / loudest) : 0));
};

const decodingContext = Effect.acquireRelease(
  Effect.try({
    try: () => new AudioContext({ sampleRate: DECODE_SAMPLE_RATE }),
    catch: () => new VoiceDecodeError(),
  }),
  (context) => Effect.promise(() => context.close()).pipe(Effect.ignore),
);

export const decodeVoicePeaks = Effect.fn("voiceMemo.decodePeaks")(function* (blob: Blob) {
  const context = yield* decodingContext;

  const bytes = yield* Effect.tryPromise({
    try: () => blob.arrayBuffer(),
    catch: () => new VoiceDecodeError(),
  });
  const buffer = yield* Effect.tryPromise({
    try: () => context.decodeAudioData(bytes),
    catch: () => new VoiceDecodeError(),
  });

  return {
    peaks: peaksFromSamples(buffer.getChannelData(0)),
    durationMs: Math.round(buffer.duration * MS_PER_SECOND),
  };
}, Effect.scoped);
