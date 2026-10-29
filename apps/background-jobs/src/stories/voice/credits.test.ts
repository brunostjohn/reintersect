import type { SpeakerEvidence } from "./types.ts";
import { describe, expect, it } from "@effect/vitest";
import { Array, DateTime, Option } from "effect";
import { evidenceChangedAt, speakerCreditIssues, speakerCreditMessage } from "./credits.ts";
import { evidenceSpeaker } from "./testFixtures.ts";

const GUESSED_FABIA = evidenceSpeaker("Fabia Rossi", {
  credit: "probable",
  personId: "person_fabia",
});

const EVIDENCE = new Map<string, SpeakerEvidence>([
  ["e1", { speakers: [GUESSED_FABIA] }],
  ["e2", { speakers: [evidenceSpeaker("Fabia Rossi", { personId: "person_fabia" })] }],
  ["e3", { speakers: [evidenceSpeaker("Voice 2", { credit: "unknown" })] }],
  ["e4", {}],
]);

const issues = (text: string, ...cites: ReadonlyArray<string>) =>
  Array.map(speakerCreditIssues({ text, cites, evidence: EVIDENCE }), ({ key, speaker }) => ({
    key,
    name: speaker.name,
    credit: speaker.credit,
  }));

describe("speakerCreditIssues", () => {
  it("flags a sentence that credits a guessed voice without probably", () => {
    expect(issues("Fabia wants to ship on Friday.", "e1")).toStrictEqual([
      { key: "e1", name: "Fabia Rossi", credit: "probable" },
    ]);
    expect(issues("Fabia Rossi wants to ship on Friday.", "e1")).toHaveLength(1);
  });

  it("accepts the credit once the sentence says probably", () => {
    expect(issues("Probably Fabia wants to ship on Friday.", "e1")).toStrictEqual([]);
    expect(issues("Fabia probably wants to ship on Friday.", "e1")).toStrictEqual([]);
  });

  it("accepts the name when another cited line confirms the same person", () => {
    expect(issues("Fabia wants to ship on Friday.", "e1", "e2")).toStrictEqual([]);
  });

  it("never lets a sentence credit an unnamed voice, even with probably", () => {
    expect(issues("Voice 2 asked for Friday.", "e3")).toStrictEqual([
      { key: "e3", name: "Voice 2", credit: "unknown" },
    ]);
    expect(issues("Probably voice 2 asked for Friday.", "e3")).toHaveLength(1);
    expect(issues("Someone on the call asked for Friday.", "e3")).toStrictEqual([]);
  });

  it("ignores sentences that don't name the speaker and lines with no speakers", () => {
    expect(issues("The team wants Friday.", "e1")).toStrictEqual([]);
    expect(issues("Fabia wants Friday.", "e4")).toStrictEqual([]);
    expect(issues("Fabiana wants Friday.", "e1")).toStrictEqual([]);
  });

  it("names the line and the person in the repair feedback", () => {
    const [guess] = speakerCreditIssues({
      text: "Fabia agreed.",
      cites: ["e1"],
      evidence: EVIDENCE,
    });

    expect(Option.map(Option.fromNullable(guess), speakerCreditMessage)).toStrictEqual(
      Option.some(
        'credits Fabia Rossi from e1, but that voice is only a guess. Write "probably Fabia Rossi" in this sentence.',
      ),
    );
  });

  it("tells the writer to say someone for an unnamed voice from a call or a memo", () => {
    const [unnamed] = speakerCreditIssues({
      text: "Voice 2 agreed.",
      cites: ["e3"],
      evidence: EVIDENCE,
    });

    expect(Option.map(Option.fromNullable(unnamed), speakerCreditMessage)).toStrictEqual(
      Option.some(
        "credits Voice 2 from e3, a voice no one has named yet. Write someone instead, such as someone on the call or someone in the memo.",
      ),
    );
  });
});

describe("evidenceChangedAt", () => {
  const at = DateTime.unsafeMake("2026-10-01T09:00:00.000Z");
  const labeledAt = DateTime.unsafeMake("2026-10-05T09:00:00.000Z");

  it("counts a later relabel as when the line last changed", () => {
    expect(
      DateTime.toEpochMillis(
        evidenceChangedAt({
          at,
          speakers: [evidenceSpeaker("Fabia Rossi", { labeledAt: Option.some(labeledAt) })],
        }),
      ),
    ).toBe(DateTime.toEpochMillis(labeledAt));
    expect(DateTime.toEpochMillis(evidenceChangedAt({ at }))).toBe(DateTime.toEpochMillis(at));
  });
});
