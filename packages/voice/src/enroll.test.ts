import type { VoiceSample } from "./types.ts";
import { describe, expect, it } from "@effect/vitest";
import { addsDiversity, isPureWindowSet, samplesToEvict, speechPurity } from "./enroll.ts";

const angle = (degrees: number) => [
  Math.cos((degrees * Math.PI) / 180),
  Math.sin((degrees * Math.PI) / 180),
];

const sample = ({
  at,
  ...overrides
}: Pick<VoiceSample, "id" | "createdAtMs"> &
  Partial<VoiceSample> & { readonly at: number }): VoiceSample => ({
  embedding: angle(at),
  channel: "memo",
  source: "memo",
  speechMs: 5000,
  ...overrides,
});

const caps = (perChannel: number, total: number) => ({ perChannel, total });

describe("isPureWindowSet", () => {
  it("accepts windows that all sound alike", () => {
    expect(isPureWindowSet([angle(0), angle(20), angle(40)])).toBe(true);
  });

  it("rejects a set where any pair falls below the purity floor", () => {
    expect(isPureWindowSet([angle(0), angle(20), angle(70)])).toBe(false);
  });

  it("treats zero or one window as pure", () => {
    expect(isPureWindowSet([])).toBe(true);
    expect(isPureWindowSet([angle(0)])).toBe(true);
  });
});

describe("addsDiversity", () => {
  it("adds the first sample", () => {
    expect(addsDiversity({ sample: angle(0), existing: [] })).toBe(true);
  });

  it("rejects a near duplicate of an existing sample", () => {
    expect(
      addsDiversity({
        sample: angle(5),
        existing: [
          sample({ id: "a", createdAtMs: 1, at: 60 }),
          sample({ id: "b", createdAtMs: 2, at: 0 }),
        ],
      }),
    ).toBe(false);
  });

  it("adds a sample that differs enough from every existing one", () => {
    expect(
      addsDiversity({ sample: angle(30), existing: [sample({ id: "a", createdAtMs: 1, at: 0 })] }),
    ).toBe(true);
  });
});

describe("speechPurity", () => {
  it("is the clean share of the speech, capped at one", () => {
    expect(speechPurity({ speechMs: 4000, cleanSpeechMs: 3000 })).toBe(0.75);
    expect(speechPurity({ speechMs: 2000, cleanSpeechMs: 2500 })).toBe(1);
  });

  it("is zero without speech", () => {
    expect(speechPurity({ speechMs: 0, cleanSpeechMs: 0 })).toBe(0);
  });
});

describe("samplesToEvict", () => {
  it("evicts nothing under the caps", () => {
    expect(
      samplesToEvict({
        samples: [
          sample({ id: "a", createdAtMs: 1, at: 0 }),
          sample({ id: "b", createdAtMs: 2, at: 1 }),
        ],
        caps: caps(2, 2),
      }),
    ).toEqual([]);
  });

  it("evicts the most redundant sample of an over-cap channel, oldest first on ties", () => {
    const samples = [
      sample({ id: "newer", createdAtMs: 2, at: 5 }),
      sample({ id: "older", createdAtMs: 1, at: 0 }),
      sample({ id: "distinct", createdAtMs: 3, at: 60 }),
    ];

    expect(samplesToEvict({ samples, caps: caps(2, 10) })).toEqual(["older"]);
  });

  it("keeps labelled samples while anything else can go", () => {
    const samples = [
      sample({ id: "labelled", createdAtMs: 1, at: 0, source: "label" }),
      sample({ id: "close", createdAtMs: 2, at: 5 }),
      sample({ id: "distinct", createdAtMs: 3, at: 60 }),
    ];

    expect(samplesToEvict({ samples, caps: caps(2, 10) })).toEqual(["close"]);
  });

  it("evicts an unlabelled sample before any labelled one, however distinct it is", () => {
    const samples = [
      sample({ id: "label-a", createdAtMs: 1, at: 0, source: "label" }),
      sample({ id: "label-b", createdAtMs: 2, at: 5, source: "label" }),
      sample({ id: "auto", createdAtMs: 3, at: 60, source: "auto" }),
    ];

    expect(samplesToEvict({ samples, caps: caps(2, 10) })).toEqual(["auto"]);
  });

  it("evicts labelled samples when nothing else is left", () => {
    const samples = [
      sample({ id: "label-a", createdAtMs: 1, at: 0, source: "label" }),
      sample({ id: "label-b", createdAtMs: 2, at: 5, source: "label" }),
      sample({ id: "label-c", createdAtMs: 3, at: 60, source: "label" }),
    ];

    expect(samplesToEvict({ samples, caps: caps(2, 10) })).toEqual(["label-a"]);
  });

  it("measures redundancy only within a channel", () => {
    const samples = [
      sample({ id: "memo-a", createdAtMs: 5, at: 0 }),
      sample({ id: "memo-b", createdAtMs: 6, at: 10 }),
      sample({ id: "personal-a", createdAtMs: 1, at: 0, channel: "personal" }),
      sample({ id: "personal-b", createdAtMs: 2, at: 40, channel: "personal" }),
    ];

    expect(samplesToEvict({ samples, caps: caps(10, 3) })).toEqual(["memo-a"]);
  });

  it("evicts a channel's only sample last when enforcing the total", () => {
    const samples = [
      sample({ id: "memo", createdAtMs: 1, at: 0 }),
      sample({ id: "room-a", createdAtMs: 2, at: 50, channel: "room" }),
      sample({ id: "room-b", createdAtMs: 3, at: 55, channel: "room" }),
    ];

    expect(samplesToEvict({ samples, caps: caps(10, 2) })).toEqual(["room-a"]);
  });

  it("enforces the per channel cap before the total", () => {
    const samples = [
      sample({ id: "memo-a", createdAtMs: 1, at: 0 }),
      sample({ id: "memo-b", createdAtMs: 2, at: 2 }),
      sample({ id: "memo-c", createdAtMs: 3, at: 80 }),
      sample({ id: "personal-a", createdAtMs: 4, at: 0, channel: "personal" }),
      sample({ id: "personal-b", createdAtMs: 5, at: 1, channel: "personal" }),
    ];

    expect(samplesToEvict({ samples, caps: caps(2, 3) })).toEqual(["memo-a", "personal-a"]);
  });
});
