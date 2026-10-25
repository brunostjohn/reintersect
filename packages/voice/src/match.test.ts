import type { Embedding, VoiceCandidate, VoiceSample } from "./types.ts";
import { describe, expect, it } from "@effect/vitest";
import { NO_MATCH_SCORE, VOICE_THRESHOLDS } from "#constants";
import { centroid, cosine, decide, personScore } from "./match.ts";

const PROBE = [1, 0];

const at = (score: number) => [score, Math.sqrt(1 - score ** 2)];

const angle = (degrees: number) => [
  Math.cos((degrees * Math.PI) / 180),
  Math.sin((degrees * Math.PI) / 180),
];

const sample = (overrides: Pick<VoiceSample, "id" | "embedding"> & Partial<VoiceSample>) => ({
  channel: "memo" as const,
  source: "memo" as const,
  createdAtMs: 0,
  speechMs: 5000,
  ...overrides,
});

const candidate = (personId: string, embeddings: ReadonlyArray<Embedding>): VoiceCandidate => ({
  personId,
  samples: embeddings.map((embedding, index) => sample({ id: `${personId}-${index}`, embedding })),
});

const scored = (personId: string, score: number) => candidate(personId, [at(score)]);

const decideFor = (
  candidates: ReadonlyArray<VoiceCandidate>,
  excluded: ReadonlyArray<string> = [],
) =>
  decide({
    embedding: PROBE,
    candidates,
    thresholds: VOICE_THRESHOLDS.memo,
    excludedPersonIds: new Set(excluded),
  });

describe("cosine", () => {
  it("scores identical, orthogonal and opposite vectors", () => {
    expect(cosine(PROBE, PROBE)).toBeCloseTo(1);
    expect(cosine(PROBE, [0, 1])).toBeCloseTo(0);
    expect(cosine(PROBE, [-1, 0])).toBeCloseTo(-1);
  });

  it("normalises inputs that are not unit length", () => {
    expect(cosine([2, 0], [3, 0])).toBeCloseTo(1);
  });

  it("returns 0 for a zero vector instead of dividing by zero", () => {
    expect(cosine([0, 0], PROBE)).toBe(0);
  });

  it("treats mismatched lengths as a defect", () => {
    expect(() => cosine([1, 0, 0], PROBE)).toThrow("same length");
  });
});

describe("centroid", () => {
  it("returns an empty embedding for no samples", () => {
    expect(centroid([])).toEqual([]);
  });

  it("returns the L2-normalised mean direction", () => {
    const [x, y] = centroid([
      sample({ id: "a", embedding: [1, 0] }),
      sample({ id: "b", embedding: [0, 1] }),
    ]);

    expect(x).toBeCloseTo(Math.SQRT1_2);
    expect(y).toBeCloseTo(Math.SQRT1_2);
  });

  it("returns the zero vector when samples cancel out", () => {
    expect(
      centroid([sample({ id: "a", embedding: [1, 0] }), sample({ id: "b", embedding: [-1, 0] })]),
    ).toEqual([0, 0]);
  });

  it("treats samples of different lengths as a defect", () => {
    expect(() =>
      centroid([sample({ id: "a", embedding: [1, 0] }), sample({ id: "b", embedding: [1, 0, 0] })]),
    ).toThrow("same length");
  });
});

describe("personScore", () => {
  it("scores a person with no samples as no match", () => {
    expect(personScore(PROBE, { personId: "a", samples: [] })).toBe(NO_MATCH_SCORE);
  });

  it("uses the mean of the three best sample cosines when it beats the centroid", () => {
    const person = candidate("a", [at(0.9), at(0.8), at(0.7), at(0.1)]);

    expect(personScore(PROBE, person)).toBeCloseTo(0.8);
  });

  it("uses the centroid cosine when it beats the sample mean", () => {
    const person = candidate("a", [angle(30), angle(-30)]);

    expect(personScore(PROBE, person)).toBeCloseTo(1);
  });

  it("averages fewer than three samples", () => {
    expect(personScore(PROBE, candidate("a", [at(0.9), at(0.9)]))).toBeCloseTo(0.9);
  });
});

describe("decide", () => {
  it("accepts a clear best match and reports the runner up", () => {
    expect(decideFor([scored("b", 0.6), scored("a", 0.9)])).toEqual({
      kind: "accept",
      personId: "a",
      score: expect.closeTo(0.9),
      runnerUp: expect.closeTo(0.6),
    });
  });

  it("suggests when the best match is above accept but inside the margin", () => {
    expect(decideFor([scored("a", 0.7), scored("b", 0.68)])).toMatchObject({
      kind: "suggest",
      personId: "a",
    });
  });

  it("suggests between the suggest and accept thresholds", () => {
    expect(decideFor([scored("a", 0.55)])).toMatchObject({
      kind: "suggest",
      personId: "a",
      runnerUp: NO_MATCH_SCORE,
    });
  });

  it("returns unknown with the best score below the suggest threshold", () => {
    expect(decideFor([scored("a", 0.4)])).toEqual({
      kind: "unknown",
      bestScore: expect.closeTo(0.4),
    });
  });

  it("returns unknown with no score when there are no candidates", () => {
    expect(decideFor([])).toEqual({ kind: "unknown", bestScore: NO_MATCH_SCORE });
  });

  it("skips excluded people for both the best match and the runner up", () => {
    expect(decideFor([scored("a", 0.9), scored("b", 0.7)], ["a"])).toMatchObject({
      kind: "accept",
      personId: "b",
      runnerUp: NO_MATCH_SCORE,
    });

    expect(decideFor([scored("a", 0.9), scored("b", 0.88)], ["b"])).toMatchObject({
      kind: "accept",
      personId: "a",
      runnerUp: NO_MATCH_SCORE,
    });
  });

  it("breaks exact score ties by person id", () => {
    expect(decideFor([scored("b", 0.9), scored("a", 0.9)])).toMatchObject({
      kind: "suggest",
      personId: "a",
    });
  });
});
