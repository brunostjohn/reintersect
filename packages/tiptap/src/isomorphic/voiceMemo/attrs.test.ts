import { Schema } from "effect";
import { describe, expect, it } from "vitest";
import {
  VOICE_MEMO_MAX_DURATION_MS,
  VoiceMemoAttrsSchema,
  voiceMemoNode,
  voiceMemoPendingMarker,
  voiceMemoText,
} from "./attrs.ts";

const memo = {
  id: "upload-1",
  durationMs: 102_000,
  peaks: [0, 0.25, 1],
  mimeType: "audio/webm",
  size: 48_000,
};

describe("VoiceMemoAttrsSchema", () => {
  it("accepts a memo, an empty waveform and the longest memo", () => {
    expect(Schema.is(VoiceMemoAttrsSchema)(memo)).toBe(true);
    expect(Schema.is(VoiceMemoAttrsSchema)({ ...memo, peaks: [] })).toBe(true);
    expect(
      Schema.is(VoiceMemoAttrsSchema)({ ...memo, durationMs: VOICE_MEMO_MAX_DURATION_MS }),
    ).toBe(true);
    expect(Schema.is(VoiceMemoAttrsSchema)({ ...memo, peaks: Array(64).fill(0.5) })).toBe(true);
  });

  it.each([
    ["an empty id", { ...memo, id: "" }],
    ["a negative duration", { ...memo, durationMs: -1 }],
    ["a fractional duration", { ...memo, durationMs: 1.5 }],
    ["a memo past fifteen minutes", { ...memo, durationMs: VOICE_MEMO_MAX_DURATION_MS + 1 }],
    ["a peak above one", { ...memo, peaks: [1.2] }],
    ["a negative peak", { ...memo, peaks: [-0.1] }],
    ["a peak that is not a number", { ...memo, peaks: [Number.NaN] }],
    ["more than 64 peaks", { ...memo, peaks: Array(65).fill(0.5) }],
    ["a non-audio mime type", { ...memo, mimeType: "video/mp4" }],
    ["a negative size", { ...memo, size: -1 }],
    ["a fractional size", { ...memo, size: 1.5 }],
  ])("rejects %s", (_, attrs) => {
    expect(Schema.is(VoiceMemoAttrsSchema)(attrs)).toBe(false);
  });
});

describe("voice memo text", () => {
  it("reads as its duration", () => {
    expect(voiceMemoText(memo)).toBe("Voice memo (1:42)");
    expect(voiceMemoText({ durationMs: 0 })).toBe("Voice memo (0:00)");
  });

  it("marks a memo whose transcript has not arrived", () => {
    expect(voiceMemoPendingMarker(memo)).toBe(
      "[voice memo 1:42 asset:upload-1, transcript pending]",
    );
  });
});

describe("voiceMemoNode", () => {
  it("builds a validated voiceMemo node", () => {
    expect(voiceMemoNode(memo)).toEqual({ type: "voiceMemo", attrs: memo });
    expect(() => voiceMemoNode({ ...memo, mimeType: "image/png" })).toThrow();
  });
});
