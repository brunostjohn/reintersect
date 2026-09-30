import { describe, expect, it } from "@effect/vitest";
import { isMicrophoneAudioTrack, isStandardParticipant, toEpochMs } from "#services/livekit/types";

describe("toEpochMs", () => {
  it("reads nanosecond strings", () => {
    expect(toEpochMs("1758620000123456789")).toBe(1_758_620_000_123);
  });

  it("reads nanosecond numbers and bigints", () => {
    expect(toEpochMs(Number(1758620000123456789n))).toBe(1_758_620_000_123);
    expect(toEpochMs(1758620000123456789n)).toBe(1_758_620_000_123);
  });

  it("keeps milliseconds", () => {
    expect(toEpochMs(1_758_620_000_123)).toBe(1_758_620_000_123);
    expect(toEpochMs("1758620000123")).toBe(1_758_620_000_123);
  });

  it("scales seconds", () => {
    expect(toEpochMs(1_758_620_000)).toBe(1_758_620_000_000);
    expect(toEpochMs("1758620000")).toBe(1_758_620_000_000);
  });

  it("treats unset and unreadable values as absent", () => {
    expect(toEpochMs(undefined)).toBeNull();
    expect(toEpochMs("0")).toBeNull();
    expect(toEpochMs("")).toBeNull();
    expect(toEpochMs("soon")).toBeNull();
  });
});

describe("participant and track predicates", () => {
  it("recognizes a microphone audio track", () => {
    expect(isMicrophoneAudioTrack({ type: 0, source: 2 })).toBe(true);
    expect(isMicrophoneAudioTrack({ type: 0, source: 4 })).toBe(false);
    expect(isMicrophoneAudioTrack({ type: 1, source: 1 })).toBe(false);
  });

  it("recognizes a standard participant", () => {
    expect(isStandardParticipant({ kind: 0 })).toBe(true);
    expect(isStandardParticipant({ kind: 2 })).toBe(false);
  });
});
