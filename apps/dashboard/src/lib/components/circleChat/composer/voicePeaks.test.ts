import { describe, expect, it } from "vitest";
import { voiceMemoDurationBucket } from "./voiceMemoCapture";
import { peaksFromSamples, VOICE_PEAK_COUNT } from "./voicePeaks";

describe("peaksFromSamples", () => {
  it("returns no peaks for silence that never started", () => {
    expect(peaksFromSamples(new Float32Array(0))).toEqual([]);
  });

  it("takes the loudest absolute sample per bucket and scales to the loudest bucket", () => {
    const samples = Float32Array.from([0.1, -0.2, 0.4, -0.8]);

    expect(peaksFromSamples(samples, 2)).toEqual([0.25, 1]);
  });

  it("caps the waveform at the attr limit", () => {
    const samples = Float32Array.from({ length: 10_000 }, (_, index) => Math.sin(index / 30));
    const peaks = peaksFromSamples(samples);

    expect(peaks).toHaveLength(VOICE_PEAK_COUNT);
    expect(Math.max(...peaks)).toBe(1);
    expect(peaks.every((peak) => peak >= 0 && peak <= 1)).toBe(true);
  });

  it("keeps fewer buckets than samples", () => {
    expect(peaksFromSamples(Float32Array.from([0.5, 0.25, 1]))).toEqual([0.5, 0.25, 1]);
  });

  it("flattens a recording with no signal to zero", () => {
    expect(peaksFromSamples(new Float32Array(8), 4)).toEqual([0, 0, 0, 0]);
  });
});

describe("voiceMemoDurationBucket", () => {
  it.each([
    [0, "lt_3s"],
    [2999, "lt_3s"],
    [3000, "3s_10s"],
    [9999, "3s_10s"],
    [10_000, "10s_1m"],
    [59_999, "10s_1m"],
    [60_000, "1m_5m"],
    [299_999, "1m_5m"],
    [300_000, "gte_5m"],
    [900_000, "gte_5m"],
  ])("puts %ims in %s", (durationMs, bucket) => {
    expect(voiceMemoDurationBucket(durationMs)).toBe(bucket);
  });
});
