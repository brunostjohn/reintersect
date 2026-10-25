import type { VoiceItemView, VoiceSpeakerView } from "./types";
import { m } from "@reintersect/copy/messages";
import { describe, expect, it } from "vitest";
import { itemPersonLabel, speakerLabel } from "./voiceMemoLabels";

const speaker = (overrides: Partial<VoiceSpeakerView> = {}): VoiceSpeakerView => ({
  id: "speaker-0",
  number: 1,
  state: "named",
  personId: "person-fabia",
  memberId: "member-fabia",
  name: "Fabia Rossi",
  external: false,
  isSender: false,
  user: null,
  ...overrides,
});

const item = (kind: VoiceItemView["kind"], person: VoiceSpeakerView): VoiceItemView => ({
  key: "1:action:0",
  kind,
  text: "Book the venue",
  person,
  atMs: null,
  window: null,
  promise: null,
});

describe("speakerLabel", () => {
  it("names a confirmed voice and marks a guessed one as probable", () => {
    expect(speakerLabel(speaker())).toBe("Fabia Rossi");
    expect(speakerLabel(speaker({ state: "probable" }))).toBe(
      m.voice_memos_voice_probably({ name: "Fabia Rossi" }),
    );
  });

  it("numbers a suggested or unnamed voice", () => {
    expect(speakerLabel(speaker({ state: "suggested", number: 2 }))).toBe(
      m.voice_memos_voice_number({ number: 2 }),
    );
    expect(speakerLabel(speaker({ state: "unnamed", name: null, number: 3 }))).toBe(
      m.voice_memos_voice_number({ number: 3 }),
    );
  });
});

describe("itemPersonLabel", () => {
  it("marks the owner or addressee of an item as probable when their voice was guessed", () => {
    const guessed = speaker({ state: "probable" });

    expect(itemPersonLabel(item("action", guessed))).toBe(
      m.voice_memos_voice_probably({ name: "Fabia Rossi" }),
    );
    expect(itemPersonLabel(item("ask", guessed))).toBe(
      m.voice_memos_item_for_probably({ name: "Fabia Rossi" }),
    );
    expect(itemPersonLabel(item("ask", speaker()))).toBe(
      m.voice_memos_item_for({ name: "Fabia Rossi" }),
    );
  });
});
