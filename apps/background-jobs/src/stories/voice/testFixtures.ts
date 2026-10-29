import type { CallSummary } from "@reintersect/calls";
import type { JSONContent } from "@tiptap/core";
import type { StoryMemoRow } from "./memoSpeakers.ts";
import type { LabeledMemoSpeakerRow } from "./relabel.ts";
import type { CallSpeakerRow } from "./speakers.ts";
import type { StoryEvidenceSpeaker } from "./types.ts";
import { CALL_SUMMARY_SCHEMA_VERSION } from "@reintersect/calls";
import { voiceMemoNode } from "@reintersect/tiptap/isomorphic";
import { Array, Option } from "effect";

export const SUMMARY_AT = new Date("2026-10-20T11:00:00.000Z");

export const LABELED_AT = new Date("2026-10-21T09:00:00.000Z");

export const FABIA_MEMBER = {
  user: { name: "Fabia Rossi", firstName: "Fabia", lastName: "Rossi" },
};

export const callSpeakerRow = (overrides: Partial<CallSpeakerRow> = {}): CallSpeakerRow => ({
  id: "voice_1",
  kind: "voice",
  guestName: null,
  memberId: null,
  personId: null,
  deviceParticipantId: "room_device",
  voiceIndex: 0,
  voiceResolution: "pending",
  voiceLabeledAt: null,
  firstJoinedAt: null,
  createdAt: new Date("2026-10-20T09:00:00.000Z"),
  actor: null,
  person: null,
  member: null,
  ...overrides,
});

export const guessedFabia = (overrides: Partial<CallSpeakerRow> = {}) =>
  callSpeakerRow({
    voiceResolution: "auto",
    memberId: "member_fabia",
    personId: "person_fabia",
    member: FABIA_MEMBER,
    ...overrides,
  });

export const evidenceSpeaker = (
  name: string,
  overrides: Partial<StoryEvidenceSpeaker> = {},
): StoryEvidenceSpeaker => ({
  name,
  personId: null,
  credit: "named",
  labeledAt: Option.none(),
  ...overrides,
});

export const callSummary = (overrides: Partial<CallSummary> = {}): CallSummary => ({
  schemaVersion: CALL_SUMMARY_SCHEMA_VERSION,
  headline: "Launch date",
  overview: { text: "The team settled the launch date.", cites: ["s0"] },
  purposes: ["decide"],
  counterpart: null,
  nextSteps: [],
  topics: [],
  ...overrides,
});

export const memoSpeakerRow = (
  overrides: Partial<LabeledMemoSpeakerRow> = {},
): LabeledMemoSpeakerRow => ({
  index: 0,
  resolution: "pending",
  person: null,
  labeledAt: null,
  ...overrides,
});

export const memoPerson = (id: string, name: string) => ({
  id,
  kind: "member" as const,
  name,
  member: null,
  mergedInto: null,
});

export const MEMO_UPLOAD_ID = "upload_memo";

type StoryMemoSegment = StoryMemoRow["segments"][number];

export const memoSegment = (
  speaker: StoryMemoSegment["speaker"],
  text = "Forty is the floor.",
): StoryMemoSegment => ({ startMs: 0, text, speaker });

export const storyMemoRow = (overrides: Partial<StoryMemoRow> = {}): StoryMemoRow => ({
  fileUploadId: MEMO_UPLOAD_ID,
  durationMs: 64_000,
  status: "ready",
  summary: null,
  segments: [],
  ...overrides,
});

export const memoMessageContent = (...fileUploadIds: ReadonlyArray<string>): JSONContent => ({
  type: "doc",
  content: Array.map(fileUploadIds, (id) =>
    voiceMemoNode({ id, durationMs: 64_000, peaks: [], mimeType: "audio/webm", size: 48_000 }),
  ),
});
