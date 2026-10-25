import type { MinuteStoredItem } from "./minuteInputs";
import type { LiveTranscriptSegment } from "./types";
import { describe, expect, it } from "@effect/vitest";
import { Option } from "effect";
import { knownItems, minutePeople, minuteSpeakerHandles } from "./minuteInputs";

type ParticipantRow = Parameters<typeof minuteSpeakerHandles>[0]["participants"][number];

const JOINED_AT = new Date("2026-10-22T09:00:00.000Z");

const BRUNO_USER = { user: { name: "Bruno St John", firstName: "Bruno", lastName: "St John" } };

const participant = (id: string, overrides: Partial<ParticipantRow>): ParticipantRow => ({
  id,
  kind: "member",
  identity: `member:${id}`,
  memberId: null,
  personId: null,
  deviceParticipantId: null,
  voiceIndex: null,
  guestName: null,
  firstJoinedAt: null,
  createdAt: JOINED_AT,
  actor: null,
  person: null,
  member: null,
  ...overrides,
});

const PARTICIPANTS = [
  participant("participant_bruno", {
    memberId: "mem_bruno",
    personId: "person_bruno",
    firstJoinedAt: JOINED_AT,
    member: BRUNO_USER,
  }),
  participant("participant_voice_bruno", {
    kind: "voice",
    identity: "voice:participant_room:0",
    memberId: "mem_bruno",
    personId: "person_bruno",
    deviceParticipantId: "participant_room",
    voiceIndex: 0,
    person: { name: "Bruno St John", kind: "member", memberId: "mem_bruno" },
    member: BRUNO_USER,
  }),
  participant("participant_voice_dana", {
    kind: "voice",
    identity: "voice:participant_room:1",
    personId: "person_dana",
    deviceParticipantId: "participant_room",
    voiceIndex: 1,
    person: { name: "Dana Okafor", kind: "external", memberId: null },
  }),
];

const spoken = (seq: number, participantId: string): LiveTranscriptSegment => ({
  id: `segment_${seq}`,
  seq,
  participantIdentity: participantId,
  name: participantId,
  startMs: seq * 5000,
  endMs: seq * 5000 + 4000,
  text: `Line ${seq}`,
  final: true,
  participantId,
  listenSessionId: "session_1",
  trackSid: "TR_room",
  transcriptVersion: 1,
});

const FINALS = [spoken(1, "participant_voice_bruno"), spoken(2, "participant_voice_dana")];

const stored = (overrides: Partial<MinuteStoredItem>): MinuteStoredItem => ({
  id: "item_1",
  kind: "action",
  text: "Send the pricing sheet",
  segmentSeq: 1,
  ownerParticipantId: null,
  addresseeMemberId: null,
  addresseePersonId: null,
  ...overrides,
});

describe("knownItems", () => {
  it("gives a room voice's item the handle of the person behind the voice", () => {
    const people = minutePeople({
      participants: PARTICIPANTS,
      finals: FINALS,
      roster: [],
      present: [{ identity: "member:participant_bruno", kind: "member", microphone: true }],
      away: [],
    });
    const speakers = minuteSpeakerHandles({ participants: PARTICIPANTS, finals: FINALS });

    const known = knownItems({
      items: [
        stored({ id: "owned", ownerParticipantId: "participant_voice_bruno" }),
        stored({ id: "asked", kind: "ask", addresseePersonId: "person_dana" }),
        stored({ id: "nobody", addresseePersonId: "person_unheard" }),
      ],
      people,
      participants: PARTICIPANTS,
      speakers,
    });

    expect(people.map(({ participantId }) => Option.getOrNull(participantId))).toStrictEqual([
      "participant_bruno",
      "participant_voice_dana",
    ]);
    expect(known.map(({ owner, addressee }) => [owner, addressee])).toStrictEqual([
      ["m1", null],
      [null, "g1"],
      [null, null],
    ]);
  });
});

describe("minutePeople", () => {
  it("keeps the Person of an outside voice and never of a member's voice", () => {
    const people = minutePeople({
      participants: [
        ...PARTICIPANTS,
        participant("participant_voice_auto", {
          kind: "voice",
          identity: "voice:participant_room:2",
          memberId: "mem_fabia",
          personId: "person_member_auto",
          deviceParticipantId: "participant_room",
          voiceIndex: 2,
          person: { name: "Fabia Ramos", kind: "member", memberId: "mem_fabia" },
        }),
      ],
      finals: [...FINALS, spoken(3, "participant_voice_auto")],
      roster: [],
      present: [],
      away: [],
    });

    expect(
      people.map(({ participantId, externalPersonId }) => [
        Option.getOrNull(participantId),
        Option.getOrNull(externalPersonId),
      ]),
    ).toStrictEqual([
      ["participant_bruno", null],
      ["participant_voice_auto", null],
      ["participant_voice_dana", "person_dana"],
    ]);
  });

  it("names an unknown room voice by its rank among the device's voices", () => {
    const people = minutePeople({
      participants: [
        participant("participant_voice_late", {
          kind: "voice",
          identity: "voice:participant_room:4",
          deviceParticipantId: "participant_room",
          voiceIndex: 4,
        }),
        participant("participant_voice_early", {
          kind: "voice",
          identity: "voice:participant_room:2",
          deviceParticipantId: "participant_room",
          voiceIndex: 2,
        }),
      ],
      finals: [],
      roster: [],
      present: [],
      away: [],
    });

    expect(
      people.map(({ participantId, name }) => [Option.getOrNull(participantId), name]),
    ).toStrictEqual([
      ["participant_voice_late", "Voice 2"],
      ["participant_voice_early", "Voice 1"],
    ]);
  });
});
