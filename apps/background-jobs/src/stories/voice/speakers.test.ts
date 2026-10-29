import type { StoryEvidenceSpeaker } from "./types.ts";
import { describe, expect, it } from "@effect/vitest";
import { m } from "@reintersect/copy/messages";
import { DateTime, HashMap, Option } from "effect";
import {
  callSpeakersOf,
  citationAuthor,
  participantCreditNames,
  provenanceSpeakerKind,
  speakerCreditFact,
  speakerLabel,
} from "./speakers.ts";
import { creditedItemText, summaryHandleSpeakers } from "./summarySpeakers.ts";
import {
  callSpeakerRow,
  callSummary,
  evidenceSpeaker,
  guessedFabia,
  LABELED_AT,
} from "./testFixtures.ts";

const view = ({ name, personId, credit, labeledAt }: StoryEvidenceSpeaker) => ({
  name,
  personId,
  credit,
  labeledAt: Option.getOrNull(Option.map(labeledAt, DateTime.toEpochMillis)),
});

const ROOM = [
  guessedFabia({ id: "voice_fabia", voiceIndex: 0 }),
  callSpeakerRow({
    id: "voice_kai",
    voiceIndex: 1,
    voiceResolution: "labeled",
    personId: "person_kai",
    person: { name: "Kai Ng", memberId: null, mergedIntoId: null },
    voiceLabeledAt: LABELED_AT,
  }),
  callSpeakerRow({ id: "voice_unknown", voiceIndex: 2, voiceResolution: "unknown" }),
  callSpeakerRow({ id: "bot", kind: "agent", deviceParticipantId: null, voiceIndex: null }),
];

describe("callSpeakersOf", () => {
  it("credits a guessed voice as probable, a labeled one by name and an unnamed one as Voice N", () => {
    const speakers = callSpeakersOf(ROOM);

    expect(Option.map(HashMap.get(speakers, "voice_fabia"), view)).toStrictEqual(
      Option.some({
        name: "Fabia Rossi",
        personId: "person_fabia",
        credit: "probable",
        labeledAt: null,
      }),
    );
    expect(Option.map(HashMap.get(speakers, "voice_kai"), view)).toStrictEqual(
      Option.some({
        name: "Kai Ng",
        personId: "person_kai",
        credit: "named",
        labeledAt: LABELED_AT.getTime(),
      }),
    );
    expect(Option.map(HashMap.get(speakers, "voice_unknown"), view)).toStrictEqual(
      Option.some({ name: "Voice 3", personId: null, credit: "unknown", labeledAt: null }),
    );
    expect(HashMap.has(speakers, "bot")).toBe(false);
  });

  it("names guests and outside guests the way the recap does", () => {
    const speakers = callSpeakersOf([
      callSpeakerRow({ id: "guest", kind: "guest", guestName: "Greta Guest" }),
      callSpeakerRow({ id: "nameless", kind: "guest", guestName: "  " }),
    ]);

    expect(Option.map(HashMap.get(speakers, "guest"), ({ name }) => name)).toStrictEqual(
      Option.some("Greta Guest"),
    );
    expect(Option.map(HashMap.get(speakers, "nameless"), ({ name }) => name)).toStrictEqual(
      Option.some(m.calls_recap_guest_fallback_name()),
    );
  });
});

describe("participantCreditNames", () => {
  it("names a summary's participant credit the way the summary saw it", () => {
    const names = participantCreditNames([
      ...ROOM,
      callSpeakerRow({
        id: "guest",
        kind: "guest",
        guestName: "Greta Guest",
        deviceParticipantId: null,
        voiceIndex: null,
      }),
    ]);

    expect(names.get("voice_kai")).toBe("Voice 2");
    expect(names.get("guest")).toBe("Greta Guest");
    expect(names.has("bot")).toBe(false);
  });
});

describe("speaker rendering", () => {
  const guessed = evidenceSpeaker("Fabia Rossi", { credit: "probable" });

  it("marks a guessed voice for the model and for people the way dev does", () => {
    expect(speakerLabel(guessed)).toBe("Fabia Rossi (probably)");
    expect(citationAuthor(guessed)).toBe(m.calls_recap_voice_probably({ name: "Fabia Rossi" }));
    expect(speakerCreditFact(guessed)).toStrictEqual({ name: "Fabia Rossi", probable: true });
  });

  it("keeps a held voice and an unnamed voice plain", () => {
    expect(speakerLabel(evidenceSpeaker("Kai Ng"))).toBe("Kai Ng");
    expect(citationAuthor(evidenceSpeaker("Voice 2", { credit: "unknown" }))).toBe("Voice 2");
  });

  it("files a resolved voice as a member and an unresolved one as a guest", () => {
    expect(provenanceSpeakerKind(guessedFabia())).toBe("member");
    expect(provenanceSpeakerKind(callSpeakerRow())).toBe("guest");
    expect(provenanceSpeakerKind(callSpeakerRow({ kind: "external" }))).toBe("guest");
  });
});

describe("summaryHandleSpeakers", () => {
  it("credits summary items through the refined attribution", () => {
    const summary = callSummary({
      handles: { m1: ["voice_fabia"], g1: ["voice_unknown"] },
    });
    const speakers = summaryHandleSpeakers({ summary, participants: ROOM });

    expect(
      creditedItemText(speakers, {
        _tag: "claim",
        text: "Friday works for the launch.",
        statedBy: "m1",
        cites: ["s0"],
      }),
    ).toBe("Fabia Rossi (probably): Friday works for the launch.");
    expect(
      creditedItemText(speakers, {
        _tag: "quote",
        text: "Ship it.",
        by: "g1",
        cites: ["s1"],
      }),
    ).toBe("Voice 3: Ship it.");
    expect(
      creditedItemText(speakers, {
        _tag: "point",
        text: "The room is booked.",
        details: [],
        cites: ["s2"],
      }),
    ).toBe("The room is booked.");
  });
});
