import { describe, expect, it } from "@effect/vitest";
import { STORY_RELABEL_MAX_CHANGES } from "#stories/jobs/contract";
import {
  callSummaryChanges,
  callVoiceSnapshots,
  memoSummaryChanges,
  snapshotChanges,
} from "./relabel.ts";
import {
  callSpeakerRow,
  callSummary,
  FABIA_MEMBER,
  guessedFabia,
  LABELED_AT,
  memoPerson,
  memoSpeakerRow,
  SUMMARY_AT,
} from "./testFixtures.ts";

const BEFORE_SUMMARY = new Date("2026-10-19T09:00:00.000Z");

const NAMES = new Map([
  ["member_bruno", "Bruno St John"],
  ["voice_1", "Voice 1"],
]);

const labeledFabia = guessedFabia({ voiceResolution: "labeled", voiceLabeledAt: LABELED_AT });

const changesFor = (credited: string, participant = labeledFabia) =>
  callSummaryChanges({
    summary: callSummary({ handles: { m1: ["voice_1"] }, handleCredits: { m1: [credited] } }),
    summaryAt: SUMMARY_AT,
    participants: [participant],
    names: NAMES,
  });

describe("snapshotChanges", () => {
  it("reports a voice refined from a guess to the same person", () => {
    const before = callVoiceSnapshots([guessedFabia()]);
    const after = callVoiceSnapshots([guessedFabia({ voiceResolution: "confirmed" })]);

    expect(snapshotChanges(before, after)).toStrictEqual([
      {
        before: { name: "Fabia Rossi", probable: true },
        after: { name: "Fabia Rossi", probable: false },
      },
    ]);
  });

  it("ignores unchanged voices, voices that appeared and every non-voice speaker", () => {
    const before = callVoiceSnapshots([
      guessedFabia(),
      callSpeakerRow({ id: "member", kind: "member", member: FABIA_MEMBER }),
    ]);
    const after = callVoiceSnapshots([
      guessedFabia(),
      callSpeakerRow({ id: "voice_new", voiceIndex: 1 }),
      callSpeakerRow({ id: "member", kind: "member", member: FABIA_MEMBER }),
    ]);

    expect(snapshotChanges(before, after)).toStrictEqual([]);
  });

  it("keeps at most the contract's number of changes", () => {
    const rows = (resolution: "pending" | "confirmed") =>
      Array.from({ length: STORY_RELABEL_MAX_CHANGES + 3 }, (_, index) =>
        callSpeakerRow({
          id: `voice_${index}`,
          voiceIndex: index,
          voiceResolution: resolution,
          personId: `person_${index}`,
          person: { name: `Person ${index}`, memberId: null, mergedIntoId: null },
        }),
      );

    expect(
      snapshotChanges(callVoiceSnapshots(rows("pending")), callVoiceSnapshots(rows("confirmed"))),
    ).toHaveLength(STORY_RELABEL_MAX_CHANGES);
  });
});

describe("callSummaryChanges", () => {
  it("reports the person a relabel replaced", () => {
    expect(changesFor("member_bruno")).toStrictEqual([
      {
        before: { name: "Bruno St John", probable: false },
        after: { name: "Fabia Rossi", probable: false },
      },
    ]);
  });

  it("drops probably when the summary's guess was confirmed after it was written", () => {
    expect(changesFor("member_fabia")).toStrictEqual([
      {
        before: { name: "Fabia Rossi", probable: true },
        after: { name: "Fabia Rossi", probable: false },
      },
    ]);
  });

  it("stays quiet for a guess no one confirmed and a label older than the summary", () => {
    expect(changesFor("member_fabia", guessedFabia())).toStrictEqual([]);
    expect(
      changesFor(
        "member_fabia",
        guessedFabia({ voiceResolution: "labeled", voiceLabeledAt: BEFORE_SUMMARY }),
      ),
    ).toStrictEqual([]);
  });

  it("names an unnamed voice someone labeled", () => {
    expect(changesFor("voice_1")).toStrictEqual([
      {
        before: { name: "Voice 1", probable: false },
        after: { name: "Fabia Rossi", probable: false },
      },
    ]);
  });

  it("needs the summary's stored handles and credits", () => {
    expect(
      callSummaryChanges({
        summary: callSummary(),
        summaryAt: SUMMARY_AT,
        participants: [labeledFabia],
        names: NAMES,
      }),
    ).toStrictEqual([]);
  });
});

describe("memoSummaryChanges", () => {
  const transcribedAt = SUMMARY_AT;

  it("reports a memo voice that went from unnamed to a person", () => {
    expect(
      memoSummaryChanges({
        credits: { "0": null },
        transcribedAt,
        speakers: [
          memoSpeakerRow({ resolution: "labeled", person: memoPerson("person_kai", "Kai Ng") }),
        ],
        names: new Map(),
      }),
    ).toStrictEqual([
      { before: { name: "Voice 1", probable: false }, after: { name: "Kai Ng", probable: false } },
    ]);
  });

  it("reports a guess confirmed after transcription and a guess that moved to someone else", () => {
    expect(
      memoSummaryChanges({
        credits: { "0": "person_kai", "1": "person_ana" },
        transcribedAt,
        speakers: [
          memoSpeakerRow({
            resolution: "labeled",
            person: memoPerson("person_kai", "Kai Ng"),
            labeledAt: LABELED_AT,
          }),
          memoSpeakerRow({
            index: 1,
            resolution: "auto",
            person: memoPerson("person_bo", "Bo Li"),
          }),
        ],
        names: new Map([["person_ana", "Ana Silva"]]),
      }),
    ).toStrictEqual([
      { before: { name: "Kai Ng", probable: true }, after: { name: "Kai Ng", probable: false } },
      { before: { name: "Ana Silva", probable: false }, after: { name: "Bo Li", probable: true } },
    ]);
  });

  it("stays quiet for speakers the summary never credited", () => {
    expect(
      memoSummaryChanges({
        credits: {},
        transcribedAt,
        speakers: [memoSpeakerRow({ resolution: "labeled", person: memoPerson("p", "Kai Ng") })],
        names: new Map(),
      }),
    ).toStrictEqual([]);
  });
});
