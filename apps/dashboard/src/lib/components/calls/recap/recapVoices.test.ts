import type { RecapVoiceParticipantSource } from "./types";
import { describe, expect, it } from "vitest";
import {
  namedMeanwhile,
  recapVoiceNames,
  recapVoices,
  voiceQuotes,
  voicesToName,
} from "./recapVoices";

const DEVICE = "participant-room";

const voice = (
  id: string,
  voiceIndex: number,
  voiceResolution: RecapVoiceParticipantSource["voiceResolution"],
  name: string | null = null,
): RecapVoiceParticipantSource => ({
  id,
  kind: "voice",
  deviceParticipantId: DEVICE,
  voiceIndex,
  voiceResolution,
  personId: name === null ? null : `person-${id}`,
  memberId: null,
  emailVerifiedAt: null,
  enrollsVoice: false,
  voiceLabeledAt: null,
  person: name === null ? null : { name },
});

const MEMBER: RecapVoiceParticipantSource = {
  id: "member-1",
  kind: "member",
  deviceParticipantId: null,
  voiceIndex: null,
  voiceResolution: null,
  personId: null,
  memberId: "member-1",
  emailVerifiedAt: null,
  enrollsVoice: false,
  voiceLabeledAt: null,
};

const CALL_ID = "call-1";

const LABELED_AT = Date.UTC(2026, 8, 24, 16, 0);

const guest = (
  id: string,
  overrides: Partial<RecapVoiceParticipantSource> = {},
): RecapVoiceParticipantSource => ({
  id,
  kind: "guest",
  deviceParticipantId: null,
  voiceIndex: null,
  voiceResolution: null,
  personId: null,
  memberId: null,
  emailVerifiedAt: null,
  enrollsVoice: false,
  voiceLabeledAt: null,
  person: null,
  ...overrides,
});

const PARTICIPANTS = [
  MEMBER,
  voice("voice-c", 2, "labeled", "Priya Raman"),
  voice("voice-a", 0, "pending"),
  voice("voice-b", 1, "auto", "Sam Lee"),
  voice("voice-d", 3, "unknown"),
  voice("voice-e", 4, "confirmed", "Ada Lovelace"),
];

const samePerson = (
  participant: RecapVoiceParticipantSource,
  personId: string,
): RecapVoiceParticipantSource => ({ ...participant, personId });

const sentence = (words: number) => `${Array.from({ length: words }, () => "pricing").join(" ")}.`;

describe("voicesToName", () => {
  it("counts pending, unknown and probable voices and skips named voices and people", () => {
    expect(voicesToName(PARTICIPANTS)).toBe(3);
  });

  it("is zero when every voice has a name", () => {
    expect(voicesToName([MEMBER, voice("voice-a", 0, "labeled", "Priya Raman")])).toBe(0);
  });

  it("doesn't ask about a probable voice of someone another voice already names", () => {
    expect(
      voicesToName([
        samePerson(voice("voice-a", 0, "labeled", "Priya Raman"), "person-priya"),
        samePerson(voice("voice-b", 1, "auto", "Priya Raman"), "person-priya"),
      ]),
    ).toBe(0);
  });
});

describe("recapVoiceNames", () => {
  it("offers voice names in a circle call the viewer joined", () => {
    const names = recapVoiceNames({
      participants: PARTICIPANTS,
      callId: CALL_ID,
      teamId: "team-1",
      teamSlug: "launch",
      viewerJoined: true,
    });

    expect(names?.audience).toEqual({ kind: "circle", teamId: "team-1", teamSlug: "launch" });
    expect(names?.voices.get("voice-b")).toEqual({
      target: { kind: "callParticipant", callId: CALL_ID, participantId: "voice-b" },
      number: 2,
      personId: "person-voice-b",
      name: "Sam Lee",
      state: "probable",
    });
    expect(names?.voices.has("member-1")).toBe(false);
  });

  it("keeps every voice, so each transcript line still finds its name", () => {
    const names = recapVoiceNames({
      participants: [
        samePerson(voice("voice-a", 0, "labeled", "Priya Raman"), "person-priya"),
        samePerson(voice("voice-b", 1, "auto", "Priya Raman"), "person-priya"),
      ],
      callId: CALL_ID,
      teamId: "team-1",
      teamSlug: "launch",
      viewerJoined: true,
    });

    expect([...(names?.voices.keys() ?? [])]).toEqual(["voice-a", "voice-b"]);
  });

  it("offers none outside a circle or to someone who wasn't there", () => {
    const options = { participants: PARTICIPANTS, callId: CALL_ID, teamSlug: "launch" };

    expect(recapVoiceNames({ ...options, teamId: null, viewerJoined: true })).toBeNull();
    expect(recapVoiceNames({ ...options, teamId: "team-1", viewerJoined: false })).toBeNull();
  });
});

describe("recapVoiceNames for guests", () => {
  const guestNames = (participants: RecapVoiceParticipantSource[]) =>
    recapVoiceNames({
      participants,
      callId: CALL_ID,
      teamId: "team-1",
      teamSlug: "launch",
      viewerJoined: true,
    })?.voices;

  it("asks who an unlinked guest is, with no voice number", () => {
    expect(guestNames([guest("guest-1")])?.get("guest-1")).toEqual({
      target: { kind: "callGuest", callId: CALL_ID, participantId: "guest-1" },
      number: null,
      personId: null,
      name: null,
      state: "unnamed",
    });
  });

  it("lets anyone correct a guest someone already named", () => {
    const named = guest("guest-1", {
      personId: "person-dana",
      voiceLabeledAt: LABELED_AT,
      person: { name: "Dana Scully" },
    });

    expect(guestNames([named])?.get("guest-1")).toEqual({
      target: { kind: "callGuest", callId: CALL_ID, participantId: "guest-1" },
      number: null,
      personId: "person-dana",
      name: "Dana Scully",
      state: "named",
    });
  });

  it("leaves out guests their entry verified or linked, and guests the backfill linked", () => {
    const names = guestNames([
      guest("verified", { emailVerifiedAt: LABELED_AT, enrollsVoice: true, personId: "person-a" }),
      guest("linked", { enrollsVoice: true, personId: "person-b" }),
      guest("backfilled", { personId: "person-c", person: { name: "Ada Lovelace" } }),
      guest("verified-unlinked", { emailVerifiedAt: LABELED_AT }),
    ]);

    expect([...(names?.keys() ?? [])]).toEqual([]);
  });

  it("never lists a guest in the voices to name", () => {
    expect(recapVoices([guest("guest-1")])).toEqual([]);
    expect(voicesToName([guest("guest-1")])).toBe(0);
  });
});

describe("recapVoices", () => {
  it("lists only voices, numbered from one and ordered by number", () => {
    expect(
      recapVoices(PARTICIPANTS).map(({ participantId, number }) => [participantId, number]),
    ).toEqual([
      ["voice-a", 1],
      ["voice-b", 2],
      ["voice-c", 3],
      ["voice-d", 4],
      ["voice-e", 5],
    ]);
  });

  it("maps resolutions to unnamed, probable and named with the person's name", () => {
    expect(
      recapVoices(PARTICIPANTS).map(({ state, name, clipKey }) => ({ state, name, clipKey })),
    ).toEqual([
      { state: "unnamed", name: null, clipKey: "voice-a" },
      { state: "probable", name: "Sam Lee", clipKey: "voice-b" },
      { state: "named", name: "Priya Raman", clipKey: null },
      { state: "unnamed", name: null, clipKey: "voice-d" },
      { state: "named", name: "Ada Lovelace", clipKey: null },
    ]);
  });

  it("treats a voice with no resolution yet as unnamed", () => {
    expect(recapVoices([voice("voice-a", 0, null)])[0]?.state).toBe("unnamed");
  });

  it("numbers voices by their rank on the device, so a restarted recorder still starts at one", () => {
    const restarted = [
      voice("voice-late", 9, "pending"),
      voice("voice-early", 8, "pending"),
      { ...voice("voice-other", 4, "pending"), deviceParticipantId: "participant-laptop" },
    ];

    expect(
      recapVoices(restarted).map(({ participantId, number }) => [participantId, number]),
    ).toEqual([
      ["voice-early", 1],
      ["voice-other", 1],
      ["voice-late", 2],
    ]);
  });
});

describe("one voice per person", () => {
  it("shows one face per person, the most certain voice, and keeps the numbers", () => {
    const voices = recapVoices([
      samePerson(voice("voice-a", 0, "auto", "Priya Raman"), "person-priya"),
      samePerson(voice("voice-b", 1, "labeled", "Priya Raman"), "person-priya"),
      voice("voice-c", 2, "pending"),
      voice("voice-d", 3, "unknown"),
    ]);

    expect(voices.map(({ participantId, number }) => [participantId, number])).toEqual([
      ["voice-b", 2],
      ["voice-c", 3],
      ["voice-d", 4],
    ]);
  });

  it("never merges unnamed voices", () => {
    expect(
      recapVoices([voice("voice-a", 0, "pending"), voice("voice-b", 1, "unknown")]).length,
    ).toBe(2);
  });
});

describe("namedMeanwhile", () => {
  const [opened] = recapVoices([voice("voice-a", 0, "pending")]);

  it("names the person someone gave the voice while the picker was open", () => {
    const now = recapVoices([samePerson(voice("voice-a", 0, "labeled", "Sam Lee"), "person-sam")]);

    expect(opened && namedMeanwhile(now, opened)).toEqual({
      personId: "person-sam",
      name: "Sam Lee",
      memberId: null,
      detail: null,
      user: null,
    });
  });

  it("stays quiet while the voice is as it was when the picker opened", () => {
    const [probable] = recapVoices([voice("voice-b", 1, "auto", "Sam Lee")]);

    expect(opened && namedMeanwhile([opened], opened)).toBeNull();
    expect(probable && namedMeanwhile([probable], probable)).toBeNull();
  });

  it("names a probable voice once someone confirms it", () => {
    const [probable] = recapVoices([voice("voice-b", 1, "auto", "Sam Lee")]);
    const confirmed = recapVoices([voice("voice-b", 1, "confirmed", "Sam Lee")]);

    expect(probable && namedMeanwhile(confirmed, probable)?.name).toBe("Sam Lee");
  });

  it("stays quiet when the voice is gone", () => {
    expect(opened && namedMeanwhile([], opened)).toBeNull();
  });
});

describe("voiceQuotes", () => {
  it("picks quotes per voice and leaves out voices that said nothing", () => {
    const quotes = voiceQuotes([
      { participantId: "voice-a", seq: 1, startMs: 0, endMs: 5000, text: sentence(12) },
      { participantId: "voice-a", seq: 2, startMs: 60_000, endMs: 65_000, text: "Yeah." },
      { participantId: "voice-b", seq: 3, startMs: 10_000, endMs: 15_000, text: sentence(10) },
    ]);

    expect(quotes.get("voice-a")?.map(({ seq }) => seq)).toContain(1);
    expect(quotes.get("voice-b")?.map(({ seq, startMs }) => ({ seq, startMs }))).toEqual([
      { seq: 3, startMs: 10_000 },
    ]);
    expect(quotes.has("voice-c")).toBe(false);
  });
});
