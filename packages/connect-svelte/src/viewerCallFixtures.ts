// i18n-ignore-file: story fixture content stands in for user-authored call titles and names
import type {
  ViewAuthor,
  ViewCall,
  ViewCallEventRow,
  ViewCallPerson,
  ViewConversation,
  ViewReplyRow,
  ViewResources,
} from "./types";
import { RECAP_SUMMARY_FIXTURES } from "@reintersect/recap-svelte/fixtures";
import {
  makeCallQuoteNode,
  makeCallSummaryQuoteNode,
  quoteNode,
} from "@reintersect/tiptap/isomorphic";
import { Array, Record } from "effect";
import { EMPTY_VIEWER_RESOURCES } from "./viewerResources";
import { AARON, MARA, MARA_REPLY } from "./viewerStoryFixtures";

type CallPersonState = Pick<ViewCallPerson, "present" | "joined" | "invited" | "rsvp" | "handle">;

const CALLS_POST_ID = "post_calls";

export const STORY_JOIN_URL = "#call-join";

export const STORY_RECAP_PATH = "#call-summary";

const DEV: ViewAuthor = { ...MARA, id: "actor_dev", name: "Dev Patel" };

const LENA: ViewAuthor = { ...MARA, id: "actor_lena", name: "Lena Ortiz" };

const SAM: ViewAuthor = { ...AARON, id: "actor_sam", name: "Sam Reyes" };

const ABSENT: CallPersonState = {
  present: false,
  joined: false,
  invited: false,
  rsvp: null,
  handle: null,
};

const actorPerson = (actor: ViewAuthor, state: Partial<CallPersonState> = {}): ViewCallPerson => ({
  kind: "actor",
  key: actor.id,
  ...ABSENT,
  ...state,
  actor,
});

const guestPerson = (name: string, state: Partial<CallPersonState> = {}): ViewCallPerson => ({
  kind: "guest",
  key: `guest:${name.toLowerCase().replaceAll(" ", "_")}`,
  ...ABSENT,
  ...state,
  name,
});

const CALL_BASE = {
  postId: CALLS_POST_ID,
  scheduledFor: null,
  durationMinutes: null,
  timeZone: null,
  startedAt: null,
  endedAt: null,
  durationSeconds: null,
  workspaceName: "Acme",
  presentCount: 0,
  people: [],
  summary: null,
  detached: false,
  joinUrl: null,
  recapPath: null,
} satisfies Omit<ViewCall, "id" | "title" | "status">;

export const SCHEDULED_CALL: ViewCall = {
  ...CALL_BASE,
  id: "call_scheduled",
  title: "Replicator upgrade dry run",
  status: "scheduled",
  scheduledFor: "2026-10-08T16:00:00.000Z",
  durationMinutes: 45,
  timeZone: "Europe/Dublin",
  joinUrl: STORY_JOIN_URL,
  people: [
    actorPerson(MARA, { invited: true, rsvp: "going" }),
    actorPerson(AARON, { invited: true, rsvp: "going" }),
    actorPerson(DEV, { invited: true, rsvp: "maybe" }),
    actorPerson(SAM, { invited: true, rsvp: "declined" }),
    actorPerson(LENA, { invited: true }),
  ],
};

export const LIVE_CALL: ViewCall = {
  ...CALL_BASE,
  id: "call_live",
  title: "Eviction storm triage",
  status: "live",
  startedAt: "2026-10-01T09:00:00.000Z",
  presentCount: 3,
  joinUrl: STORY_JOIN_URL,
  people: [
    actorPerson(MARA, { present: true, joined: true }),
    actorPerson(AARON, { present: true, joined: true }),
    guestPerson("Priya Raman", { present: true, joined: true }),
    actorPerson(DEV, { joined: true }),
  ],
};

export const LIVE_EMPTY_CALL: ViewCall = {
  ...LIVE_CALL,
  id: "call_live_empty",
  presentCount: 0,
  people: Array.map(LIVE_CALL.people, (person) => ({ ...person, present: false })),
};

export const ENDED_CALL: ViewCall = {
  ...CALL_BASE,
  id: "call_ended",
  title: "Importer launch plan",
  status: "ended",
  scheduledFor: "2026-09-29T15:00:00.000Z",
  durationMinutes: 45,
  startedAt: "2026-09-29T15:01:00.000Z",
  endedAt: "2026-09-29T15:43:00.000Z",
  durationSeconds: 2520,
  summary: RECAP_SUMMARY_FIXTURES.decide,
  recapPath: STORY_RECAP_PATH,
  people: [
    actorPerson(MARA, { joined: true, handle: "m1" }),
    actorPerson(DEV, { joined: true, handle: "m2" }),
    actorPerson(AARON, { joined: true, handle: "g1" }),
    actorPerson(SAM, { joined: true, handle: "g2" }),
    guestPerson("Priya Raman", { joined: true, handle: "g3" }),
    actorPerson(LENA, { invited: true, rsvp: "declined" }),
  ],
};

export const ENDED_WITHOUT_SUMMARY_CALL: ViewCall = {
  ...ENDED_CALL,
  id: "call_ended_quiet",
  title: null,
  durationSeconds: 40,
  summary: null,
  recapPath: null,
};

export const CANCELLED_CALL: ViewCall = {
  ...CALL_BASE,
  id: "call_cancelled",
  title: "Pricing page review",
  status: "cancelled",
  scheduledFor: "2026-10-03T14:00:00.000Z",
  durationMinutes: 30,
  people: [actorPerson(MARA, { invited: true, rsvp: "going" })],
};

export const DETACHED_CALL: ViewCall = {
  ...SCHEDULED_CALL,
  id: "call_detached",
  title: "Northwind handover",
  scheduledFor: "2026-10-06T10:00:00.000Z",
  durationMinutes: 30,
  workspaceName: "Northwind",
  detached: true,
  joinUrl: null,
};

export const STORY_CALLS = [
  LIVE_CALL,
  SCHEDULED_CALL,
  ENDED_CALL,
  CANCELLED_CALL,
  DETACHED_CALL,
] as const;

export const callResources = (calls: ReadonlyArray<ViewCall>): ViewResources => ({
  ...EMPTY_VIEWER_RESOURCES,
  calls: Record.fromEntries(Array.map(calls, (call) => [call.id, call])),
});

export const CALL_RESOURCES = callResources([
  ...STORY_CALLS,
  LIVE_EMPTY_CALL,
  ENDED_WITHOUT_SUMMARY_CALL,
]);

const callEvent = (
  event: Omit<ViewCallEventRow, "kind" | "callScheduledFor"> &
    Partial<Pick<ViewCallEventRow, "callScheduledFor">>,
): ViewCallEventRow => ({ kind: "event", callScheduledFor: null, ...event });

export const CALL_STARTED_EVENT = callEvent({
  id: "event_call_started",
  sortPath: "0001",
  createdAt: "2026-09-29T15:01:00.000Z",
  actor: AARON,
  eventKind: "callStarted",
  callId: ENDED_CALL.id,
});

export const CALL_ENDED_EVENT = callEvent({
  id: "event_call_ended",
  sortPath: "0003",
  createdAt: "2026-09-29T15:43:00.000Z",
  actor: null,
  eventKind: "callEnded",
  callId: ENDED_CALL.id,
});

export const CALL_MOVED_EVENT = callEvent({
  id: "event_call_moved",
  sortPath: "0004",
  createdAt: "2026-09-30T08:00:00.000Z",
  actor: MARA,
  eventKind: "callMoved",
  callId: SCHEDULED_CALL.id,
  callScheduledFor: SCHEDULED_CALL.scheduledFor,
});

export const CALL_THREAD: ReadonlyArray<ViewReplyRow> = [
  CALL_STARTED_EVENT,
  { ...MARA_REPLY, sortPath: "0002" },
  CALL_ENDED_EVENT,
  CALL_MOVED_EVENT,
];

const CALL_QUOTE_MESSAGE_ID = "message_brief";

const CALL_SOURCE_SLUG = "rocicorp";

const TRANSCRIPT_QUOTE = makeCallQuoteNode({
  source: {
    kind: "call",
    id: ENDED_CALL.id,
    postId: CALLS_POST_ID,
    fromSeq: 4,
    toSeq: 5,
    startMs: 192_000,
    spokenAt: null,
  },
  turns: [
    { name: "Aaron Boodman", text: "Retries are the main risk, so telemetry goes in first." },
  ],
});

const CHAT_QUOTE = quoteNode({
  source: {
    kind: "callMessage",
    id: CALL_QUOTE_MESSAGE_ID,
    callId: ENDED_CALL.id,
    postId: CALLS_POST_ID,
    teamSlug: CALL_SOURCE_SLUG,
    authorName: "Priya Raman",
    sentAt: Date.parse("2026-09-29T15:20:00.000Z"),
  },
  anchor: { exact: "brief goes out Wednesday", prefix: "", suffix: "", start: 0 },
  content: [
    {
      type: "paragraph",
      content: [{ type: "text", text: "The partner brief goes out Wednesday." }],
    },
  ],
});

const SUMMARY_QUOTE = makeCallSummaryQuoteNode({
  source: {
    kind: "callSummary",
    id: ENDED_CALL.id,
    postId: CALLS_POST_ID,
    teamSlug: CALL_SOURCE_SLUG,
    target: { _tag: "overview" },
  },
  lines: ["The team picked Thursday for the importer launch."],
});

const UNSHARED_SUMMARY_QUOTE = makeCallSummaryQuoteNode({
  source: {
    kind: "callSummary",
    id: ENDED_WITHOUT_SUMMARY_CALL.id,
    postId: CALLS_POST_ID,
    teamSlug: CALL_SOURCE_SLUG,
    target: { _tag: "overview" },
  },
  lines: ["Pricing stays where it is for the pilot."],
});

export const CALLS_CONVERSATION: ViewConversation = {
  id: CALLS_POST_ID,
  title: "Replicator 0.25 upgrade: calls and follow-ups",
  author: MARA,
  createdAt: "2026-09-28T09:00:00.000Z",
  editedAt: null,
  lastActivityAt: "2026-09-30T08:00:00.000Z",
  replyCount: 1,
  decision: null,
  reactions: [],
  content: {
    type: "doc",
    content: [
      {
        type: "paragraph",
        content: [{ type: "text", text: "Booking the calls for the upgrade here." }],
      },
      TRANSCRIPT_QUOTE,
      CHAT_QUOTE,
      SUMMARY_QUOTE,
      UNSHARED_SUMMARY_QUOTE,
    ],
  },
  fileIds: [],
  callIds: Array.map(STORY_CALLS, ({ id }) => id),
  participants: [MARA, AARON],
  resources: CALL_RESOURCES,
};
