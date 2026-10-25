import type { CallTranscriptLine, CallVoice } from "$lib/components/calls/types";
import { m } from "@reintersect/copy/messages";
import { describe, expect, it } from "vitest";
import {
  attributedVoiceName,
  currentVoiceIdentity,
  faceIdentity,
  isMultiVoiceDevice,
  liveVoiceNumbers,
  oneFacePerPerson,
  renameVoiceLines,
  unattributedRoomLines,
  upsertVoice,
  voiceName,
  voicesOfDevice,
} from "./liveSpeakers";

const voice = (overrides: Partial<CallVoice> & Pick<CallVoice, "index">): CallVoice => ({
  deviceIdentity: "member:room",
  voiceIdentity: `voice:device-1:${overrides.index}`,
  personId: null,
  memberId: null,
  name: null,
  resolution: "pending",
  confidence: null,
  suggestion: null,
  ...overrides,
});

const line = (seq: number, participantIdentity: string, name: string): CallTranscriptLine => ({
  id: `line-${seq}`,
  seq,
  participantIdentity,
  name,
  startMs: seq * 1000,
  endMs: seq * 1000 + 900,
  text: `words ${seq}`,
  final: true,
});

describe("voiceName", () => {
  it("shows the name only once the voice is resolved", () => {
    const fabia = voice({ index: 1, name: "Fabia", resolution: "auto" });
    const pending = voice({ index: 1, name: "Fabia", resolution: "pending" });
    const unknown = voice({ index: 2, resolution: "unknown" });
    const numbers = liveVoiceNumbers([voice({ index: 0 }), fabia, unknown]);

    expect(voiceName(fabia, numbers)).toBe("Fabia");
    expect(voiceName(pending, numbers)).toBe(m.calls_room_voice_label({ number: 2 }));
    expect(voiceName(unknown, numbers)).toBe(m.calls_room_voice_label({ number: 3 }));
  });

  it("numbers a restarted device's voices from one", () => {
    const late = voice({ index: 9 });
    const early = voice({ index: 8 });
    const numbers = liveVoiceNumbers([late, early]);

    expect(voiceName(early, numbers)).toBe(m.calls_room_voice_label({ number: 1 }));
    expect(voiceName(late, numbers)).toBe(m.calls_room_voice_label({ number: 2 }));
  });
});

describe("attributedVoiceName", () => {
  it("credits a guessed voice as probably them until someone confirms it", () => {
    const guessed = voice({ index: 1, name: "Fabia", resolution: "auto" });
    const numbers = liveVoiceNumbers([voice({ index: 0 }), guessed]);

    expect(attributedVoiceName(guessed, numbers)).toBe(
      m.calls_room_voice_probably({ name: "Fabia" }),
    );
    expect(attributedVoiceName({ ...guessed, resolution: "confirmed" }, numbers)).toBe("Fabia");
    expect(attributedVoiceName({ ...guessed, resolution: "labeled" }, numbers)).toBe("Fabia");
  });

  it("falls back to the voice number when the voice has no name yet", () => {
    const pending = voice({ index: 1, name: "Fabia", resolution: "pending" });
    const numbers = liveVoiceNumbers([voice({ index: 0 }), pending]);

    expect(attributedVoiceName(pending, numbers)).toBe(m.calls_room_voice_label({ number: 2 }));
  });
});

describe("upsertVoice", () => {
  it("replaces a voice by identity and keeps device then index order", () => {
    const first = voice({ index: 1 });
    const zero = voice({ index: 0 });
    const named = { ...first, name: "Fabia", resolution: "labeled" as const };

    const voices = upsertVoice(upsertVoice(upsertVoice([], first), zero), named);

    expect(voices).toEqual([zero, named]);
  });
});

describe("renameVoiceLines", () => {
  it("renames buffered voice lines to the current name and leaves others untouched", () => {
    const fabia = voice({ index: 1, name: "Fabia", resolution: "confirmed" });
    const member = line(1, "member:grace", "Grace");
    const lines = [member, line(2, fabia.voiceIdentity, "Voice 2")];

    const renamed = renameVoiceLines(lines, [fabia]);

    expect(renamed[0]).toBe(member);
    expect(renamed[1]?.name).toBe("Fabia");
  });

  it("captions a guessed voice as probably them and drops it once confirmed", () => {
    const guessed = voice({ index: 1, name: "Fabia", resolution: "auto" });
    const lines = [line(1, guessed.voiceIdentity, "Voice 2")];

    expect(renameVoiceLines(lines, [guessed])[0]?.name).toBe(
      m.calls_room_voice_probably({ name: "Fabia" }),
    );
    expect(renameVoiceLines(lines, [{ ...guessed, resolution: "confirmed" }])[0]?.name).toBe(
      "Fabia",
    );
  });

  it("returns the same array when there are no voices", () => {
    const lines = [line(1, "member:grace", "Grace")];

    expect(renameVoiceLines(lines, [])).toBe(lines);
  });
});

describe("unattributedRoomLines", () => {
  it("never credits the room device's owner with speech no voice was matched to", () => {
    const lines = [line(1, "member:room", "Sam Hale"), line(2, "member:laptop", "Karen Doyle")];
    const multi = [{ deviceIdentity: "member:room", mode: "multi" as const }];

    expect(Array.from(unattributedRoomLines(lines, multi), ({ name }) => name)).toEqual([
      m.calls_room_someone(),
      "Karen Doyle",
    ]);
  });

  it("keeps the owner's name while the device hears one person", () => {
    const lines = [line(1, "member:room", "Sam Hale")];

    expect(unattributedRoomLines(lines, [{ deviceIdentity: "member:room", mode: "single" }])).toBe(
      lines,
    );
    expect(unattributedRoomLines(lines, null)).toBe(lines);
  });
});

describe("device voices", () => {
  it("finds a device's voices, its multi mode and the voice heard last", () => {
    const voices = [
      voice({ index: 0 }),
      voice({ index: 1 }),
      voice({ index: 0, deviceIdentity: "member:other", voiceIdentity: "voice:device-2:0" }),
    ];
    const mine = voicesOfDevice(voices, "member:room");
    const lines = [line(1, "voice:device-1:1", "Voice 2"), line(2, "voice:device-1:0", "Voice 1")];

    expect(mine).toHaveLength(2);
    expect(currentVoiceIdentity({ lines, voices: mine })).toBe("voice:device-1:0");
    expect(
      isMultiVoiceDevice([{ deviceIdentity: "member:room", mode: "multi" }], "member:room"),
    ).toBe(true);
    expect(isMultiVoiceDevice([], "member:room")).toBe(false);
    expect(isMultiVoiceDevice(null, "member:room")).toBe(false);
  });
});

describe("one face per person", () => {
  const priya = { personId: "person-priya", name: "Priya Raman" };
  const voices = [
    voice({ index: 0, ...priya, resolution: "auto" }),
    voice({ index: 1, ...priya, resolution: "labeled" }),
    voice({ index: 2 }),
    voice({ index: 3, resolution: "unknown" }),
  ];

  it("keeps the most certain voice of each person and every unnamed voice", () => {
    expect(oneFacePerPerson(voices).map(({ voiceIdentity }) => voiceIdentity)).toEqual([
      "voice:device-1:1",
      "voice:device-1:2",
      "voice:device-1:3",
    ]);
  });

  it("keeps the device numbers of the voices it shows", () => {
    const numbers = liveVoiceNumbers(voices);

    expect(oneFacePerPerson(voices).map((face) => numbers.get(face.voiceIdentity))).toEqual([
      2, 3, 4,
    ]);
  });

  it("lights the person's face when their other voice speaks", () => {
    expect(faceIdentity(voices, "voice:device-1:0")).toBe("voice:device-1:1");
    expect(faceIdentity(voices, "voice:device-1:2")).toBe("voice:device-1:2");
    expect(faceIdentity(voices, "voice:elsewhere")).toBe("voice:elsewhere");
    expect(faceIdentity(voices, null)).toBeNull();
  });
});
