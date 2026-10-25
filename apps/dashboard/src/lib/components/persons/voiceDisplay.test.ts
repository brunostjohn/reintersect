import type { VoiceDisplayState } from "./types";
import { describe, expect, it } from "vitest";
import { countsAsPerson, oneVoicePerPerson, voiceDisplayState } from "./voiceDisplay";

describe("voiceDisplayState", () => {
  it("names a voice someone confirmed or labeled", () => {
    expect(voiceDisplayState("confirmed", "Fabia")).toBe("named");
    expect(voiceDisplayState("labeled", "Fabia")).toBe("named");
  });

  it("marks a guessed voice as probable", () => {
    expect(voiceDisplayState("auto", "Fabia")).toBe("probable");
  });

  it("offers a pending match as a suggestion", () => {
    expect(voiceDisplayState("pending", "Fabia")).toBe("suggested");
  });

  it("leaves a voice unnamed without a person or a match", () => {
    expect(voiceDisplayState("unknown", "Fabia")).toBe("unnamed");
    expect(voiceDisplayState(null, "Fabia")).toBe("unnamed");
    expect(voiceDisplayState("confirmed", null)).toBe("unnamed");
    expect(voiceDisplayState("auto", null)).toBe("unnamed");
  });
});

describe("countsAsPerson", () => {
  it("counts named and probable voices as the person", () => {
    expect(countsAsPerson("named")).toBe(true);
    expect(countsAsPerson("probable")).toBe(true);
    expect(countsAsPerson("suggested")).toBe(false);
    expect(countsAsPerson("unnamed")).toBe(false);
  });
});

describe("oneVoicePerPerson", () => {
  const voice = (id: string, personId: string | null, state: VoiceDisplayState) => ({
    id,
    personId,
    state,
  });

  it("keeps one face per person, the one named most surely", () => {
    const guess = voice("v1", "sam", "probable");
    const labeled = voice("v2", "sam", "named");
    const sender = voice("v0", "test-user", "named");

    expect(oneVoicePerPerson([sender, guess, labeled])).toEqual([sender, labeled]);
  });

  it("keeps the first of two equally sure voices of one person", () => {
    const first = voice("v1", "sam", "probable");
    const second = voice("v2", "sam", "probable");

    expect(oneVoicePerPerson([first, second])).toEqual([first]);
  });

  it("never folds unnamed voices or suggestions into a person", () => {
    const named = voice("v1", "sam", "named");
    const suggestion = voice("v2", "sam", "suggested");
    const unnamed = voice("v3", null, "unnamed");
    const another = voice("v4", null, "unnamed");

    expect(oneVoicePerPerson([named, suggestion, unnamed, another])).toEqual([
      named,
      suggestion,
      unnamed,
      another,
    ]);
  });
});
