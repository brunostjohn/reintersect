// i18n-ignore-file: Storybook fixture data, never rendered by the app

import type {
  CallEcho,
  CallHeadline,
  CallLiveItem,
  CallTopics,
  CallTranscriptLine,
  CallVoice,
} from "$lib/components/calls/types";
import { makeParticipant } from "./fixtures";

export const ROOM_DEVICE_IDENTITY = "member:self";

const voiceIdentity = (index: number) => `voice:device-self:${index}`;

const voice = (index: number, overrides: Partial<CallVoice> = {}): CallVoice => ({
  deviceIdentity: ROOM_DEVICE_IDENTITY,
  voiceIdentity: voiceIdentity(index),
  index,
  personId: null,
  memberId: null,
  name: null,
  resolution: "pending",
  confidence: null,
  suggestion: null,
  ...overrides,
});

export const VOICE_BRUNO = voice(0, {
  personId: "person-bruno",
  memberId: "self",
  name: "Bruno St John",
  resolution: "auto",
  confidence: 0.81,
});

export const VOICE_FABIA = voice(1, {
  personId: "person-fabia",
  name: "Fabia Kerr",
  resolution: "labeled",
  confidence: 0.74,
});

export const VOICE_UNKNOWN = voice(2, { resolution: "unknown", confidence: 0.31 });

export const VOICE_SUGGESTED = voice(3, {
  resolution: "pending",
  confidence: 0.55,
  suggestion: { personId: "person-sam", name: "Sam Lee" },
});

export const ROOM_VOICES: readonly CallVoice[] = [VOICE_BRUNO, VOICE_FABIA, VOICE_UNKNOWN];

export const ROOM_VOICES_WITH_SUGGESTION: readonly CallVoice[] = [...ROOM_VOICES, VOICE_SUGGESTED];

export const VOICE_BRUNO_AGAIN = voice(4, {
  personId: "person-bruno",
  memberId: "self",
  name: "Bruno St John",
  resolution: "labeled",
  confidence: 0.88,
});

export const ROOM_VOICES_ONE_PERSON_TWICE: readonly CallVoice[] = [
  ...ROOM_VOICES,
  VOICE_BRUNO_AGAIN,
];

export const ROOM_SELF = makeParticipant({
  identity: ROOM_DEVICE_IDENTITY,
  name: "Bruno St John",
  isLocal: true,
  roomDevice: true,
});

const line = (seq: number, speaker: CallVoice, text: string, final = true): CallTranscriptLine => ({
  id: `room-line-${seq}`,
  seq,
  participantIdentity: speaker.voiceIdentity,
  name: speaker.name ?? `Voice ${speaker.index + 1}`,
  startMs: 700_000 + seq * 4000,
  endMs: 700_000 + seq * 4000 + 3500,
  text,
  final,
});

export const ROOM_TRANSCRIPT: readonly CallTranscriptLine[] = [
  line(1, VOICE_BRUNO, "So for the Acme pilot we said forty-five a seat last time."),
  line(2, VOICE_FABIA, "We can't go below forty a seat, that's the floor."),
  line(3, VOICE_UNKNOWN, "Legal wants to see the order form before Thursday."),
  line(4, VOICE_FABIA, "Okay so the pilot starts November third", false),
];

export const ROOM_HEADLINE: CallHeadline = { text: "on the seat floor for Acme", atMs: 760_000 };

export const ROOM_TOPICS: CallTopics = { revision: 3, topics: ["Pricing for the Acme pilot"] };

const item = (overrides: Partial<CallLiveItem> & Pick<CallLiveItem, "id" | "kind" | "text">) =>
  ({
    status: "open",
    quote: overrides.text,
    seq: 1,
    atMs: 720_000,
    speakerIdentity: VOICE_FABIA.voiceIdentity,
    speakerName: "Fabia Kerr",
    ownerParticipantId: null,
    ownerIdentity: null,
    ownerName: null,
    ownerMemberId: null,
    addresseeMemberId: null,
    addresseeName: null,
    reachesAt: null,
    createdAt: Date.now() - 60_000,
    ...overrides,
  }) satisfies CallLiveItem;

export const ROOM_ITEMS: readonly CallLiveItem[] = [
  item({ id: "room-agreed", kind: "agreement", text: "Pilot starts Nov 3", atMs: 718_000 }),
  item({
    id: "room-action",
    kind: "action",
    text: "Send Acme the order form",
    atMs: 722_000,
    ownerIdentity: "member:self",
    ownerName: "Bruno St John",
    ownerMemberId: "self",
  }),
  item({
    id: "room-ask",
    kind: "ask",
    text: "Check whether legal can review the order form by Thursday",
    atMs: 728_000,
    speakerIdentity: VOICE_UNKNOWN.voiceIdentity,
    speakerName: "Voice 3",
  }),
];

export const ROOM_ECHOES: readonly CallEcho[] = [
  {
    id: "room-echo-decision",
    kind: "decision",
    text: "Pilot pricing at $45 a seat",
    quote: null,
    permalink: null,
    observedAt: Date.UTC(2026, 8, 30),
    sourceLabel: null,
    memberId: null,
    action: null,
    atMs: 715_000,
  },
];

export const ROOM_NOTE_ITEM = item({
  id: "room-onboarding",
  kind: "note",
  text: "Welcome sequence moves to day 2",
  atMs: 905_000,
});
