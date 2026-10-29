import type { CallSegment, MemoryCall } from "#memory/callSelect";
import { describe, expect, it } from "@effect/vitest";
import { Array, HashMap, HashSet } from "effect";
import { callSpeakers, callTurnEntries } from "#memory/callTurns";

const STARTED_AT = new Date("2026-10-20T15:00:00.000Z");

type MemoryParticipant = MemoryCall["participants"][number];

const doc = (text: string) => ({
  type: "doc",
  content: [{ type: "paragraph", content: [{ type: "text", text }] }],
});

const memberRow = (id: string, firstName: string): MemoryParticipant => ({
  id: `participant-${id}`,
  kind: "member",
  memberId: id,
  personId: null,
  deviceParticipantId: null,
  voiceIndex: null,
  voiceResolution: null,
  guestName: null,
  firstJoinedAt: STARTED_AT,
  actor: null,
  person: null,
  member: { id, deactivated: false, timeZone: null, user: { firstName, lastName: "Test" } },
});

const brunoVoice = (voiceResolution: MemoryParticipant["voiceResolution"]): MemoryParticipant => ({
  id: "participant-voice-bruno",
  kind: "voice",
  memberId: "member-bruno",
  personId: "person-bruno",
  deviceParticipantId: "participant-member-ines",
  voiceIndex: 0,
  voiceResolution,
  guestName: null,
  firstJoinedAt: null,
  actor: null,
  person: { name: "Bruno Test", kind: "member" },
  member: {
    id: "member-bruno",
    deactivated: false,
    timeZone: null,
    user: { firstName: "Bruno", lastName: "Test" },
  },
});

const callWith = (voice: MemoryParticipant): MemoryCall => ({
  id: "call-room",
  organizationId: "org-1",
  teamId: "circle-1",
  postId: "post-1",
  createdById: "member-ines",
  createdAt: STARTED_AT,
  startedAt: STARTED_AT,
  timelineOriginMs: BigInt(STARTED_AT.getTime()),
  transcriptVersion: 1,
  summary: null,
  summaryTranscriptVersion: 1,
  createdBy: { userId: "user-ines", timeZone: null },
  team: { name: "Offsite", visibility: "public", org: { name: "Reintersect" } },
  post: {
    id: "post-1",
    authorId: "member-ines",
    title: doc("Offsite plan"),
    content: doc("Planning the offsite."),
    createdAt: STARTED_AT,
  },
  participants: [memberRow("member-ines", "Ines"), memberRow("member-bruno", "Bruno"), voice],
  chatMessages: [],
});

const SEGMENTS: ReadonlyArray<CallSegment> = [
  {
    id: "segment-1",
    seq: 1,
    participantId: "participant-voice-bruno",
    startMs: 0,
    endMs: 2000,
    text: "I'll send the deck tonight.",
  },
  {
    id: "segment-2",
    seq: 2,
    participantId: "participant-member-bruno",
    startMs: 6000,
    endMs: 8000,
    text: "And I'll book the room.",
  },
];

const turnTexts = (voice: MemoryParticipant) => {
  const call = callWith(voice);
  const { guests, members } = callSpeakers(
    call,
    HashSet.fromIterable(Array.map(SEGMENTS, ({ participantId }) => participantId)),
  );
  const speakerByParticipantId = HashMap.fromIterable(
    [...members, ...guests].flatMap((speaker) =>
      speaker.participantIds.map((participantId) => [participantId, speaker] as const),
    ),
  );

  return Array.map(
    callTurnEntries({ call, cited: HashSet.empty(), segments: SEGMENTS, speakerByParticipantId }),
    ({ speakerHandle, text }) => ({ speakerHandle, text }),
  );
};

describe("callTurnEntries", () => {
  it("names a guessed voice as probable while it still counts as the person it matched", () => {
    expect(turnTexts(brunoVoice("auto"))).toEqual([
      { speakerHandle: "m2", text: "Bruno Test (probably) (0:00): I'll send the deck tonight." },
      { speakerHandle: "m2", text: "Bruno Test (0:06): And I'll book the room." },
    ]);
  });

  it("names a confirmed voice as the person", () => {
    expect(turnTexts(brunoVoice("confirmed"))).toEqual([
      { speakerHandle: "m2", text: "Bruno Test (0:00): I'll send the deck tonight." },
      { speakerHandle: "m2", text: "Bruno Test (0:06): And I'll book the room." },
    ]);
  });
});
