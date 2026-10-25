// i18n-ignore-file: story fixture transcripts, names and summaries are sample user content.
import type { VoiceMemoAttrs } from "@reintersect/tiptap/isomorphic";
import type { StoryZeroView } from "$lib/components/agents/storyZero";
import type { WhosThisCandidate } from "$lib/components/persons/types";
import type {
  VoiceMemoSegmentSource,
  VoiceMemoSource,
  VoiceMemoSpeakerSource,
  VoiceTopicLinkView,
} from "./types";
import { FILE_PREVIEW_FIXTURES } from "@reintersect/ui/file-preview/fixtures";
import { VOICE_ALREADY_NAMED_ENTITY } from "@reintersect/zero/mutations";
import { Array } from "effect";
import { COMPLETE } from "$lib/components/agents/storyZero";

export const STORY_SENDER_MEMBER_ID = "member-story";

export type VoiceLabelRejection = "none" | "named" | "failed";

export const VOICE_LABEL_REJECTIONS = {
  named: {
    type: "app" as const,
    message: "Someone already named this voice",
    details: {
      _tag: "AlreadyExistsException",
      message: "Someone already named this voice",
      entityName: VOICE_ALREADY_NAMED_ENTITY,
    },
  },
  failed: { type: "app" as const, message: "The sync connection dropped" },
};

export const STORY_AUDIO_SRC = FILE_PREVIEW_FIXTURES.mp3.url;

export const STORY_MESSAGE_ID = "message-voice-story";

export const STORY_FILED_POST_ID = "post-acme-renewal";

const PEAKS = Array.makeBy(64, (index) =>
  Number((0.25 + 0.75 * Math.abs(Math.sin(index / 3.1) * Math.cos(index / 7.3))).toFixed(3)),
);

export const storyVoiceAttrs = (durationMs: number): VoiceMemoAttrs => ({
  id: "upload-voice-story",
  durationMs,
  peaks: PEAKS,
  mimeType: "audio/webm",
  size: Math.round(durationMs * 6),
});

const BRUNO: VoiceMemoSpeakerSource = {
  id: "speaker-bruno",
  index: 0,
  personId: "person-bruno",
  resolution: "confirmed",
  person: {
    id: "person-bruno",
    name: "Bruno St John",
    kind: "member",
    memberId: STORY_SENDER_MEMBER_ID,
  },
};

const SAM: VoiceMemoSpeakerSource = {
  id: "speaker-sam",
  index: 1,
  personId: "person-sam",
  resolution: "confirmed",
  person: { id: "person-sam", name: "Sam Lee", kind: "external", memberId: null },
};

const DANA: VoiceMemoSpeakerSource = {
  id: "speaker-dana",
  index: 1,
  personId: "person-dana",
  resolution: "confirmed",
  person: {
    id: "person-dana",
    name: "Dana Whitfield-Montgomery",
    kind: "external",
    memberId: null,
  },
};

const UNKNOWN: VoiceMemoSpeakerSource = {
  id: "speaker-unknown",
  index: 2,
  personId: null,
  resolution: "unknown",
  person: null,
};

const LINES = [
  "Quick one on Acme before the renewal call on Thursday.",
  "I want us to hold the pricing floor at forty a seat, no lower.",
  "If they push, we trade term length, not price.",
  "Sam, can you send them the revised quote with the annual option?",
  "Yeah, I'll get it out tonight with the usage numbers attached.",
  "And can legal look at the liability cap before we send anything?",
  "I think they'll want the cap at twelve months of fees.",
  "Fine by me as long as security review stays out of scope.",
];

const segment = (seq: number, speakerId: string, text: string): VoiceMemoSegmentSource => ({
  id: `segment-${seq}`,
  seq,
  speakerId,
  startMs: seq * 7000,
  endMs: seq * 7000 + 6000,
  text,
});

const SPEAKER_ORDER = [
  BRUNO.id,
  BRUNO.id,
  BRUNO.id,
  BRUNO.id,
  SAM.id,
  UNKNOWN.id,
  SAM.id,
  BRUNO.id,
];

const SUMMARY = {
  version: 1,
  headline: "Hold the Acme pricing floor at $40 a seat",
  gist: "Bruno wants to trade term length, not price, at Thursday's renewal.",
  topics: [{ title: "Acme renewal", summary: "Floor and quote.", segmentSeqs: [0, 1, 2, 3] }],
  items: [
    {
      kind: "action",
      text: "Send Acme the revised quote with the annual option and usage numbers",
      speaker: 1,
      owner: 1,
      addressee: null,
      segmentSeq: 4,
    },
    {
      kind: "ask",
      text: "Can legal review the liability cap before the quote goes out?",
      speaker: 2,
      owner: null,
      addressee: 0,
      segmentSeq: 5,
    },
  ],
};

const TOPIC_EVENTS = [
  { rootPostId: STORY_FILED_POST_ID, voiceMemoTopicIndex: 0 },
  { rootPostId: "post-pricing", voiceMemoTopicIndex: 1 },
  { rootPostId: "post-legal", voiceMemoTopicIndex: 2 },
];

const TOPIC_TITLES: Readonly<Record<string, string>> = {
  [STORY_FILED_POST_ID]: "Acme renewal",
  "post-pricing": "Q4 pricing floor",
  "post-legal": "Contract review queue",
};

export const STORY_MEMO_TOPICS: ReadonlyArray<VoiceTopicLinkView> = Array.map(
  TOPIC_EVENTS,
  ({ rootPostId }) => ({ postId: rootPostId, title: TOPIC_TITLES[rootPostId] ?? "" }),
);

export const STORY_DO_IT_PROVIDERS = [
  {
    id: "voice-story-provider",
    provider: "AnthropicClaudeCode",
    accountEmail: "bruno@acme.com",
    createdAt: Date.UTC(2026, 9, 1, 9, 0),
    refreshFailedAt: null,
  },
];

const memo = (overrides: Partial<VoiceMemoSource>): VoiceMemoSource => ({
  id: "memo-story",
  fileUploadId: "upload-voice-story",
  senderMemberId: STORY_SENDER_MEMBER_ID,
  durationMs: 58_000,
  status: "ready",
  summary: null,
  speakers: [],
  segments: [],
  ...overrides,
});

export const STORY_MEMO_PENDING = memo({ status: "pending" });

export const STORY_MEMO_TRANSCRIBING = memo({ status: "transcribing" });

export const STORY_MEMO_FAILED = memo({ status: "failed" });

export const STORY_MEMO_FAILED_OTHER = memo({ status: "failed", senderMemberId: "member-fabia" });

export const STORY_MEMO_SINGLE = memo({
  durationMs: 21_000,
  summary: { ...SUMMARY, headline: "Hold the Acme floor at $40 a seat", items: [] },
  speakers: [BRUNO],
  segments: Array.map(LINES.slice(0, 3), (text, seq) => segment(seq, BRUNO.id, text)),
});

export const STORY_MEMO_THREE_VOICES = memo({
  summary: SUMMARY,
  speakers: [BRUNO, SAM, UNKNOWN],
  segments: Array.map(LINES, (text, seq) => segment(seq, SPEAKER_ORDER[seq] ?? BRUNO.id, text)),
  topicEvents: TOPIC_EVENTS,
});

export const STORY_MEMO_THREE_VOICES_OTHER = memo({
  ...STORY_MEMO_THREE_VOICES,
  senderMemberId: "member-fabia",
});

export const STORY_MEMO_EXTERNAL_PROMISE = memo({
  ...STORY_MEMO_THREE_VOICES,
  promises: [
    {
      id: "person-promise-quote",
      personId: "person-sam",
      sourceKey: "memo:memo-story:4",
      text: "Send Acme the revised quote with the annual option and usage numbers",
      dueAt: Date.UTC(2026, 9, 24, 17, 0),
      probable: false,
      person: { name: "Sam Lee" },
      owedTo: { user: { name: "Bruno St John" } },
    },
  ],
});

export const STORY_MEMO_PROBABLE = memo({
  ...STORY_MEMO_THREE_VOICES,
  speakers: [BRUNO, { ...SAM, resolution: "auto" }, UNKNOWN],
});

export const STORY_MEMO_MERGED_VOICES = memo({
  ...STORY_MEMO_THREE_VOICES,
  speakers: [
    BRUNO,
    { ...SAM, resolution: "auto" },
    { ...UNKNOWN, personId: SAM.personId, resolution: "labeled", person: SAM.person },
  ],
});

export const STORY_MEMO_SUGGESTED = memo({
  summary: SUMMARY,
  speakers: [BRUNO, { ...SAM, resolution: "pending" }, UNKNOWN],
  segments: Array.map(LINES, (text, seq) => segment(seq, SPEAKER_ORDER[seq] ?? BRUNO.id, text)),
});

export const STORY_MEMO_LONG_HEADLINE = memo({
  ...STORY_MEMO_THREE_VOICES,
  summary: {
    ...SUMMARY,
    headline: "Hold the Acme pricing floor at $40 a seat and trade term length, never price",
    gist: "Bruno wants to keep the floor at forty a seat through Thursday's renewal and give ground on term length, not price. Dana sends the revised quote with the annual option and usage numbers tonight, and legal should check the liability cap before anything goes out, since Acme will likely ask for twelve months of fees.",
  },
  speakers: [BRUNO, DANA, UNKNOWN],
  segments: Array.map(STORY_MEMO_THREE_VOICES.segments, (line) =>
    line.speakerId === SAM.id ? { ...line, speakerId: DANA.id } : line,
  ),
});

const extraVoice = (
  index: number,
  person: VoiceMemoSpeakerSource["person"] = null,
): VoiceMemoSpeakerSource => ({
  id: `speaker-extra-${index}`,
  index,
  personId: person?.id ?? null,
  resolution: person === null ? "unknown" : "confirmed",
  person,
});

const voicedSegments = (speakers: ReadonlyArray<VoiceMemoSpeakerSource>) =>
  Array.map(LINES, (text, seq) =>
    segment(seq, speakers[seq % speakers.length]?.id ?? BRUNO.id, text),
  );

const FIVE_VOICES = [
  BRUNO,
  { ...SAM, resolution: "auto" as const },
  UNKNOWN,
  {
    ...extraVoice(3, { id: "person-priya", name: "Priya Raman", kind: "external", memberId: null }),
    resolution: "pending" as const,
  },
  extraVoice(4),
];

export const STORY_MEMO_FIVE_VOICES = memo({
  summary: SUMMARY,
  speakers: FIVE_VOICES,
  segments: voicedSegments(FIVE_VOICES),
  topicEvents: TOPIC_EVENTS,
});

export const STORY_MEMO_FIVE_VOICES_OTHER = memo({
  ...STORY_MEMO_FIVE_VOICES,
  senderMemberId: "member-fabia",
});

const CROWD_VOICES = [
  BRUNO,
  SAM,
  extraVoice(2, {
    id: "person-fabia",
    name: "Fabia Rossi",
    kind: "member",
    memberId: "member-fabia",
  }),
  extraVoice(3, { id: "person-kai", name: "Kai Nakamura", kind: "member", memberId: "member-kai" }),
  extraVoice(4, { id: "person-priya", name: "Priya Raman", kind: "external", memberId: null }),
  { ...DANA, index: 5 },
  extraVoice(6),
];

export const STORY_MEMO_CROWD = memo({
  summary: SUMMARY,
  speakers: CROWD_VOICES,
  segments: voicedSegments(CROWD_VOICES),
  topicEvents: TOPIC_EVENTS,
});

export const STORY_MEMO_LONG = memo({
  durationMs: 840_000,
  summary: { ...SUMMARY, headline: "Weekly pipeline walk-through", items: [] },
  speakers: [BRUNO, SAM],
  segments: Array.makeBy(120, (seq) =>
    segment(seq, seq % 3 === 0 ? SAM.id : BRUNO.id, LINES[seq % LINES.length] ?? ""),
  ),
});

export const STORY_MEMO_NO_SPEECH = memo({ durationMs: 4000, speakers: [BRUNO] });

export const STORY_LONG_LINES = STORY_MEMO_LONG.segments;

export const STORY_MEMBER_CANDIDATES: ReadonlyArray<WhosThisCandidate> = [
  {
    personId: "person-bruno",
    name: "Bruno St John",
    memberId: STORY_SENDER_MEMBER_ID,
    detail: null,
    user: { name: "Bruno St John" },
  },
  {
    personId: "person-fabia",
    name: "Fabia Rossi",
    memberId: "member-fabia",
    detail: null,
    user: { name: "Fabia Rossi" },
  },
  {
    personId: "person-kai",
    name: "Kai Nakamura",
    memberId: "member-kai",
    detail: null,
    user: { name: "Kai Nakamura" },
  },
];

export const STORY_EXTERNAL_CANDIDATES: ReadonlyArray<WhosThisCandidate> = [
  { personId: "person-sam", name: "Sam Lee", memberId: null, detail: "acme.com", user: null },
  {
    personId: "person-priya",
    name: "Priya Raman",
    memberId: null,
    detail: "priya@northwind.io",
    user: null,
  },
];

const memberRow = ({ personId, name, memberId, user }: WhosThisCandidate) => ({
  id: personId,
  name,
  memberId,
  member: { id: memberId, user },
});

const externalRow = ({ personId, name, detail }: WhosThisCandidate) => ({
  id: personId,
  name,
  memberId: null,
  domain: detail,
  email: null,
});

export const candidateView = (queryName: string | undefined): StoryZeroView | undefined => {
  if (queryName === "circles.members") {
    return {
      current: STORY_MEMBER_CANDIDATES.map(({ memberId }) => ({ memberId })),
      details: COMPLETE,
    };
  }
  if (queryName === "people.memberPersons") {
    return { current: STORY_MEMBER_CANDIDATES.map(memberRow), details: COMPLETE };
  }
  if (queryName === "people.circleExternals") {
    return { current: STORY_EXTERNAL_CANDIDATES.map(externalRow), details: COMPLETE };
  }

  return undefined;
};

const STORY_CROWD_SIZE = 80;

export const crowdView = (queryName: string | undefined): StoryZeroView | undefined =>
  queryName === "people.circleExternals"
    ? {
        current: Array.makeBy(STORY_CROWD_SIZE, (index) => ({
          id: `person-guest-${index + 1}`,
          name: `Guest ${index + 1}`,
          memberId: null,
          domain: "example.com",
          email: null,
        })),
        details: COMPLETE,
      }
    : candidateView(queryName);
