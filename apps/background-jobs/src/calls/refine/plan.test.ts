import type { LiveVoice, RoomSegment } from "./types.ts";
import { describe, expect, it } from "@effect/vitest";
import { planVoices } from "./plan.ts";

const voice = (participantId: string, overrides: Partial<LiveVoice> = {}): LiveVoice => ({
  participantId,
  voiceIndex: 0,
  resolution: "pending",
  personId: null,
  ...overrides,
});

const segment = (
  id: string,
  participantId: string,
  startMs: number,
  endMs: number,
): RoomSegment => ({
  id,
  participantId,
  startMs,
  endMs,
});

const SPEAKERS = [
  { speaker: 0, startMs: 0, endMs: 10_000 },
  { speaker: 1, startMs: 10_000, endMs: 20_000 },
  { speaker: 2, startMs: 20_000, endMs: 30_000 },
];

const NEW_IDS = new Map([
  [0, "new-0"],
  [1, "new-1"],
  [2, "new-2"],
]);

describe("planVoices", () => {
  it("merges two live voices of one offline speaker into the one that spoke most", () => {
    const plan = planVoices({
      segments: [
        segment("s1", "voice-a", 0, 6000),
        segment("s2", "voice-b", 6000, 8000),
        segment("s3", "voice-c", 12_000, 18_000),
      ],
      speakerSpans: SPEAKERS,
      voices: [voice("voice-a"), voice("voice-b", { voiceIndex: 1 }), voice("voice-c")],
      newVoiceIds: NEW_IDS,
    });

    expect(plan.merges).toEqual([{ from: "voice-b", into: "voice-a" }]);
    expect(plan.moves).toEqual([{ segmentId: "s2", participantId: "voice-a" }]);
    expect(plan.created).toEqual([]);
    expect(plan.voices).toEqual(
      new Map([
        [0, "voice-a"],
        [1, "voice-c"],
      ]),
    );
  });

  it("creates a voice for an offline speaker nobody heard live and moves whole segments to it", () => {
    const plan = planVoices({
      segments: [segment("s1", "voice-a", 0, 9000), segment("s2", "device", 21_000, 29_000)],
      speakerSpans: SPEAKERS,
      voices: [voice("voice-a")],
      newVoiceIds: NEW_IDS,
    });

    expect(plan.created).toEqual([2]);
    expect(plan.voices.get(2)).toBe("new-2");
    expect(plan.moves).toEqual([{ segmentId: "s2", participantId: "new-2" }]);
  });

  it("reassigns a segment by its majority speaker and never splits it", () => {
    const plan = planVoices({
      segments: [segment("s1", "voice-a", 8000, 15_000)],
      speakerSpans: SPEAKERS,
      voices: [voice("voice-a"), voice("voice-c")],
      newVoiceIds: NEW_IDS,
    });

    expect(plan.moves).toEqual([]);
    expect(plan.voices.get(1)).toBe("voice-a");
  });

  it("never moves words away from a voice someone labeled", () => {
    const plan = planVoices({
      segments: [segment("s1", "voice-a", 0, 9000), segment("s2", "labeled", 1000, 2000)],
      speakerSpans: SPEAKERS,
      voices: [voice("voice-a"), voice("labeled", { resolution: "labeled", personId: "dana" })],
      newVoiceIds: NEW_IDS,
    });

    expect(plan.merges).toEqual([]);
    expect(plan.moves).toEqual([]);
  });

  it("keeps a segment with no majority speaker where it was", () => {
    const plan = planVoices({
      segments: [segment("s1", "device", 40_000, 45_000)],
      speakerSpans: SPEAKERS,
      voices: [],
      newVoiceIds: NEW_IDS,
    });

    expect(plan).toEqual({ voices: new Map(), created: [], merges: [], moves: [] });
  });
});
