import type { CallSummary } from "@reintersect/calls";
import type { ConnectCallMirrorPerson } from "@reintersect/database";
import type { CallMirrorDocumentRow } from "./callMirrorDocuments";
import type { CallSegmentRow, CallTranscriptRow } from "./callTranscriptDocuments";
import { CALL_SUMMARY_SCHEMA_VERSION } from "@reintersect/calls";
import { chatBody, EMPTY_CHAT_BODY } from "#calls/chatTextFixtures";

export const CALL_ORIGIN_MS = Date.parse("2026-09-20T10:00:00.000Z");

export const callEpochSeconds = (offsetMs: number) =>
  Math.floor((CALL_ORIGIN_MS + offsetMs) / 1000);

export const callEpochMs = (offsetMs: number) => CALL_ORIGIN_MS + offsetMs;

const paragraph = (text: string) => ({
  type: "doc",
  content: [{ type: "paragraph", content: [{ type: "text", text }] }],
});

export const CALL_SUMMARY = {
  schemaVersion: CALL_SUMMARY_SCHEMA_VERSION,
  headline: "Launch timing",
  overview: { text: "The team agreed to ship on Friday after the review.", cites: ["s0"] },
  purposes: ["decide"],
  counterpart: null,
  nextSteps: [],
  topics: [
    {
      title: "Launch date",
      purpose: "decide",
      items: [{ _tag: "agreement", text: "Ship on Friday after the review.", cites: ["s0"] }],
    },
  ],
} satisfies CallSummary;

export const CALL_ROW: CallTranscriptRow = {
  id: "call-1",
  organizationId: "org-1",
  teamId: "circle-1",
  postId: "post-1",
  createdById: "member-1",
  createdBy: { userId: "user-1" },
  status: "ended",
  processingStatus: "ready",
  title: null,
  transcriptVersion: 2,
  summaryTranscriptVersion: 2,
  summary: CALL_SUMMARY,
  timelineOriginMs: BigInt(CALL_ORIGIN_MS),
  startedAt: new Date(CALL_ORIGIN_MS),
  summaryAt: new Date(CALL_ORIGIN_MS + 3_600_000),
  createdAt: new Date(CALL_ORIGIN_MS - 60_000),
  updatedAt: new Date(CALL_ORIGIN_MS + 3_700_000),
  team: { slug: "launch" },
  post: { id: "post-1", title: paragraph("Launch plan"), aiGeneratedTitle: null },
  participants: [
    {
      id: "participant-ada",
      kind: "member",
      memberId: "member-1",
      personId: null,
      deviceParticipantId: null,
      voiceIndex: null,
      voiceResolution: null,
      guestName: null,
      firstJoinedAt: new Date(CALL_ORIGIN_MS),
      createdAt: new Date(CALL_ORIGIN_MS - 60_000),
      member: { user: { firstName: "Ada", lastName: "Lovelace", name: "Ada Lovelace" } },
      actor: null,
      person: null,
    },
    {
      id: "participant-sam",
      kind: "guest",
      memberId: null,
      personId: null,
      deviceParticipantId: null,
      voiceIndex: null,
      voiceResolution: null,
      guestName: "Sam",
      firstJoinedAt: new Date(CALL_ORIGIN_MS + 1000),
      createdAt: new Date(CALL_ORIGIN_MS - 30_000),
      member: null,
      actor: null,
      person: null,
    },
    {
      id: "participant-agent",
      kind: "agent",
      memberId: null,
      personId: null,
      deviceParticipantId: null,
      voiceIndex: null,
      voiceResolution: null,
      guestName: null,
      firstJoinedAt: new Date(CALL_ORIGIN_MS + 2000),
      createdAt: new Date(CALL_ORIGIN_MS),
      member: null,
      actor: null,
      person: null,
    },
  ],
  chatMessages: [
    {
      id: "chat-1",
      participantId: "participant-sam",
      body: chatBody("Here is the launch doc."),
      createdAt: new Date(CALL_ORIGIN_MS + 3000),
    },
    {
      id: "chat-2",
      participantId: "participant-ada",
      body: EMPTY_CHAT_BODY,
      createdAt: new Date(CALL_ORIGIN_MS + 4000),
    },
  ],
};

export const CALL_SEGMENTS: ReadonlyArray<CallSegmentRow> = [
  {
    id: "segment-0",
    seq: 0,
    participantId: "participant-ada",
    startMs: 0,
    endMs: 2000,
    text: "We ship Friday.",
  },
  {
    id: "segment-1",
    seq: 1,
    participantId: "participant-ada",
    startMs: 2500,
    endMs: 4000,
    text: "After the review.",
  },
  {
    id: "segment-2",
    seq: 2,
    participantId: "participant-sam",
    startMs: 5000,
    endMs: 6000,
    text: "Works for me.",
  },
  {
    id: "segment-3",
    seq: 3,
    participantId: "participant-agent",
    startMs: 7000,
    endMs: 8000,
    text: "Noted the launch date.",
  },
  {
    id: "segment-4",
    seq: 4,
    participantId: "participant-ada",
    startMs: 20_000,
    endMs: 21_000,
    text: "  ",
  },
];

const mirrorPerson = (
  person: Pick<ConnectCallMirrorPerson, "key" | "kind" | "name"> & Partial<ConnectCallMirrorPerson>,
): ConnectCallMirrorPerson => ({
  identity: `${person.kind}:${person.key}`,
  actorId: null,
  workspaceName: null,
  avatarUrl: null,
  present: false,
  joined: true,
  invited: false,
  rsvp: null,
  handle: null,
  ...person,
});

export const CALL_MIRROR_ROW: CallMirrorDocumentRow = {
  id: "mirror-1",
  organizationId: "org-2",
  teamId: "circle-2",
  postId: "post-2",
  title: "Launch sync with Rocicorp",
  startedAt: new Date(CALL_ORIGIN_MS),
  createdAt: new Date(CALL_ORIGIN_MS - 60_000),
  summary: CALL_SUMMARY,
  team: { slug: "partners" },
  post: { id: "post-2", title: paragraph("Launch plan"), aiGeneratedTitle: null },
  people: [
    mirrorPerson({ key: "dana", kind: "external", name: "Dana Okafor", workspaceName: "Rocicorp" }),
    mirrorPerson({ key: "ada", kind: "local", name: "Ada Lovelace" }),
    mirrorPerson({ key: "sam", kind: "guest", name: "Sam" }),
    mirrorPerson({ key: "kofi", kind: "external", name: "Kofi", joined: false, invited: true }),
  ],
};
