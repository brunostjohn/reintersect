import type {
  CallCatchUp,
  CallHeadline,
  CallLiveItem,
  CallLiveState,
} from "$lib/components/calls/types";
import { catchUpFor } from "$lib/components/calls/room/catchUp";
import { STORY_AGENDA } from "$lib/components/calls/stories/liveFixtures";

export const CATCH_UP_SELF_MEMBER_ID = "member-ada";

const MINUTE = 60_000;

export const STORY_HEADLINE: CallHeadline = {
  text: "on the pricing page now",
  atMs: 22 * MINUTE,
};

const storyItem = (
  overrides: Partial<CallLiveItem> & Pick<CallLiveItem, "id" | "kind" | "text" | "atMs" | "seq">,
): CallLiveItem => ({
  status: "open",
  quote: overrides.text,
  speakerIdentity: "member:member-grace",
  speakerName: "Grace Hopper",
  ownerParticipantId: null,
  ownerIdentity: null,
  ownerName: null,
  ownerMemberId: null,
  addresseeMemberId: null,
  addresseeName: null,
  reachesAt: null,
  createdAt: Date.UTC(2026, 8, 30, 14, 0),
  ...overrides,
});

export const STORY_ITEMS: readonly CallLiveItem[] = [
  storyItem({
    id: "call_action_214",
    kind: "action",
    atMs: 21 * MINUTE + 12_000,
    seq: 214,
    text: "Bring the annual plan numbers before we lock the tiers",
    quote:
      "Ada had the numbers on the annual plan, we should wait for her before we lock the tiers.",
    ownerParticipantId: "participant-ada",
    ownerIdentity: `member:${CATCH_UP_SELF_MEMBER_ID}`,
    ownerName: "Ada Lovelace",
    ownerMemberId: CATCH_UP_SELF_MEMBER_ID,
  }),
  storyItem({
    id: "call_agreement_188",
    kind: "agreement",
    atMs: 19 * MINUTE + 40_000,
    seq: 188,
    text: "Three tiers, and the starter plan comes off the page for now",
    speakerIdentity: "member:member-sam",
    speakerName: "Sam Altmore",
  }),
  storyItem({
    id: "call_action_170",
    kind: "action",
    atMs: 18 * MINUTE + 5000,
    seq: 170,
    text: "Rewrite the comparison table copy before Thursday and send it round",
    speakerIdentity: "member:member-noor",
    speakerName: "Noor Haddad",
    ownerParticipantId: "participant-noor",
    ownerIdentity: "member:member-noor",
    ownerName: "Noor Haddad",
    ownerMemberId: "member-noor",
  }),
  storyItem({
    id: "call_agreement_142",
    kind: "agreement",
    atMs: 15 * MINUTE + 30_000,
    seq: 142,
    text: "The trial stays at thirty days for design partners, no card up front",
    speakerIdentity: "guest:guest-priya",
    speakerName: "Priya from Northwind",
  }),
  storyItem({
    id: "call_ask_118",
    kind: "ask",
    atMs: 12 * MINUTE + 50_000,
    seq: 118,
    text: "Get the invoice template in front of finance this week",
  }),
];

export const STORY_NOTE_FOR_YOU: CallLiveItem = storyItem({
  id: "call_note_201",
  kind: "note",
  atMs: 20 * MINUTE + 30_000,
  seq: 201,
  text: "Finance wants the annual numbers by Friday",
  quote: "Note for Ada: finance wants the annual numbers by Friday.",
  speakerIdentity: "member:member-sam",
  speakerName: "Sam Altmore",
  addresseeMemberId: CATCH_UP_SELF_MEMBER_ID,
  addresseeName: "Ada Lovelace",
  reachesAt: Date.UTC(2026, 9, 1, 7, 0),
});

const linesOf = (items: readonly CallLiveItem[]) =>
  catchUpFor({
    items,
    headline: STORY_HEADLINE,
    fromMs: 0,
    toMs: Number.POSITIVE_INFINITY,
    selfMemberId: CATCH_UP_SELF_MEMBER_ID,
    listenerStates: ["listening"],
  }).lines;

export const CATCH_UP_FIXTURES = {
  headlineOnly: { headline: STORY_HEADLINE, lines: [], listened: true },
  oneLine: { headline: STORY_HEADLINE, lines: linesOf(STORY_ITEMS.slice(1, 2)), listened: true },
  threeLines: { headline: STORY_HEADLINE, lines: linesOf(STORY_ITEMS.slice(0, 3)), listened: true },
  fiveLines: { headline: STORY_HEADLINE, lines: linesOf(STORY_ITEMS), listened: true },
  noteForYou: {
    headline: STORY_HEADLINE,
    lines: linesOf([STORY_NOTE_FOR_YOU, ...STORY_ITEMS.slice(0, 4)]),
    listened: true,
  },
  nothingMissed: { headline: null, lines: [], listened: true },
  notListened: { headline: null, lines: [], listened: false },
} satisfies Record<string, CallCatchUp>;

const QUIET = {
  echoes: [],
  moments: [],
  agenda: null,
  doIts: [],
  topics: null,
  offRecordSince: null,
  voices: null,
  speakers: [],
} as const;

export const LIVE_FIXTURES = {
  headlineOnly: { listener: "listening", ...QUIET, headline: STORY_HEADLINE, items: [] },
  oneLine: {
    listener: "listening",
    ...QUIET,
    headline: STORY_HEADLINE,
    items: STORY_ITEMS.slice(1, 2),
  },
  threeLines: {
    listener: "listening",
    ...QUIET,
    headline: STORY_HEADLINE,
    items: STORY_ITEMS.slice(0, 3),
  },
  fiveLines: {
    listener: "listening",
    ...QUIET,
    headline: STORY_HEADLINE,
    items: STORY_ITEMS,
  },
  noteForYou: {
    listener: "listening",
    ...QUIET,
    headline: STORY_HEADLINE,
    items: [...STORY_ITEMS, STORY_NOTE_FOR_YOU],
  },
  stillOpenOnly: {
    listener: "listening",
    ...QUIET,
    agenda: STORY_AGENDA.open,
    headline: null,
    items: [],
  },
  fiveLinesStillOpen: {
    listener: "listening",
    ...QUIET,
    agenda: STORY_AGENDA.oneCovered,
    headline: STORY_HEADLINE,
    items: STORY_ITEMS,
  },
  allCovered: {
    listener: "listening",
    ...QUIET,
    agenda: STORY_AGENDA.allCovered,
    headline: null,
    items: [],
  },
  nothingMissed: { listener: "listening", ...QUIET, headline: null, items: [] },
  notListened: { listener: "down", ...QUIET, headline: null, items: [] },
} satisfies Record<string, CallLiveState>;
