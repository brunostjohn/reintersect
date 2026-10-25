import type { CallSummary } from "@reintersect/calls";
import type { CallCounterparts } from "#calls/counterparts/types";
import type { MirrorCall, MirrorParticipant, MirrorSegment } from "#memory/callSelect";
import { describe, expect, it } from "@effect/vitest";
import { COUNTERPART_PROMISE_TAG } from "@reintersect/agent-memory";
import { CALL_SUMMARY_REINTERSECT_OWNER, CALL_SUMMARY_SCHEMA_VERSION } from "@reintersect/calls";
import { Array, HashMap, HashSet, Option } from "effect";
import { callMirrorWrites } from "#memory/callMirrorWrites";

const STARTED_AT = new Date("2026-10-20T15:00:00.000Z");

const at = (offsetMs: number) => new Date(STARTED_AT.getTime() + offsetMs);

const INES = {
  id: "member-ines",
  deactivated: false,
  user: { name: "Ines Okafor", firstName: "Ines", lastName: "Okafor" },
};

const BRUNO = {
  id: "member-bruno",
  deactivated: false,
  user: { name: "Bruno St John", firstName: "Bruno", lastName: "St John" },
};

const memberRow = (member: typeof INES, joinedAt: Date): MirrorParticipant => ({
  id: `participant-${member.id}`,
  kind: "member",
  memberId: member.id,
  personId: null,
  voiceResolution: null,
  guestName: null,
  firstJoinedAt: joinedAt,
  createdAt: joinedAt,
  member,
  person: null,
});

const brunoVoice = (voiceResolution: MirrorParticipant["voiceResolution"]): MirrorParticipant => ({
  id: "participant-voice-bruno",
  kind: "voice",
  memberId: BRUNO.id,
  personId: "person-bruno",
  voiceResolution,
  guestName: null,
  firstJoinedAt: null,
  createdAt: at(2000),
  member: BRUNO,
  person: { memberId: BRUNO.id },
});

const SEGMENTS: ReadonlyArray<MirrorSegment> = [
  {
    id: "segment-1",
    seq: 1,
    participantId: "participant-voice-bruno",
    startMs: 0,
    text: "I'll send the deck tonight.",
  },
  {
    id: "segment-2",
    seq: 2,
    participantId: "participant-member-bruno",
    startMs: 4000,
    text: "And I'll book the room.",
  },
];

const SUMMARY: CallSummary = {
  schemaVersion: CALL_SUMMARY_SCHEMA_VERSION,
  headline: "Deck and room for the offsite",
  overview: { text: "Bruno picked up the deck and the room.", cites: ["s1"] },
  purposes: ["sync"],
  counterpart: null,
  nextSteps: [
    { owner: "m2", text: "Send the deck tonight.", due: null, cites: ["s1"] },
    { owner: "m2", text: "Book the room.", due: null, cites: ["s2"] },
  ],
  topics: [],
};

const callWith = (voice: MirrorParticipant): MirrorCall => ({
  id: "call-room",
  organizationId: "org-1",
  teamId: "circle-1",
  postId: "post-1",
  createdAt: STARTED_AT,
  startedAt: STARTED_AT,
  timelineOriginMs: BigInt(STARTED_AT.getTime()),
  summary: SUMMARY,
  summaryAt: at(3_600_000),
  summaryTranscriptVersion: 1,
  createdBy: { id: INES.id, userId: "user-ines" },
  participants: [memberRow(INES, STARTED_AT), memberRow(BRUNO, at(1000)), voice],
});

const NO_COUNTERPARTS: CallCounterparts = {
  all: [],
  byParticipant: HashMap.empty(),
  internalParticipantIds: HashSet.empty(),
  primary: Option.none(),
};

const writesFor = (summary: CallSummary, voice: MirrorParticipant) =>
  callMirrorWrites({
    call: callWith(voice),
    counterparts: NO_COUNTERPARTS,
    recordedAt: at(3_600_000),
    segments: SEGMENTS,
    summary,
    transcriptVersion: 1,
  });

const commitmentTexts = (voice: MirrorParticipant) =>
  Array.filterMap(writesFor(SUMMARY, voice), ({ kind, text }) =>
    Option.liftPredicate(text, () => kind === "commitment"),
  );

describe("callMirrorWrites", () => {
  it("names the owner as probable only for a step heard from a guessed voice", () => {
    expect(commitmentTexts(brunoVoice("auto"))).toEqual([
      "Bruno St John (probably): Send the deck tonight.",
      "Bruno St John: Book the room.",
    ]);
  });

  it("names the owner plainly once someone confirms the voice", () => {
    expect(commitmentTexts(brunoVoice("labeled"))).toEqual([
      "Bruno St John: Send the deck tonight.",
      "Bruno St John: Book the room.",
    ]);
  });

  it("names Reintersect on a step the call gave it and ties the commitment to no member", () => {
    const writes = writesFor(
      {
        ...SUMMARY,
        nextSteps: [
          ...SUMMARY.nextSteps,
          {
            owner: CALL_SUMMARY_REINTERSECT_OWNER,
            text: "Draft the pricing sheet.",
            due: null,
            cites: ["s2"],
          },
        ],
      },
      brunoVoice("labeled"),
    );
    const reintersect = Array.findFirst(writes, ({ text }) =>
      text.includes("Draft the pricing sheet."),
    );

    expect(
      Option.getOrNull(
        Option.map(reintersect, ({ kind, text, aboutMemberId, tag, provenance }) => ({
          kind,
          text,
          aboutMemberId,
          tag,
          authors: Array.map(provenance, ({ authorMemberId }) => authorMemberId),
        })),
      ),
    ).toEqual({
      kind: "commitment",
      text: "Reintersect: Draft the pricing sheet.",
      aboutMemberId: null,
      tag: null,
      authors: [null],
    });
    expect(Array.some(writes, ({ tag }) => tag === COUNTERPART_PROMISE_TAG)).toBe(false);
  });
});
