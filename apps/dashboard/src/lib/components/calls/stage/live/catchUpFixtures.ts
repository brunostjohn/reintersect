import type {
  CallCatchUp,
  CallCatchUpLine,
  CallHeadline,
  CallLiveState,
  CallMoment,
} from "$lib/components/calls/types";
import { STORY_AGENDA } from "$lib/components/calls/stories/liveFixtures";

export const CATCH_UP_SELF_MEMBER_ID = "member-ada";

const MINUTE = 60_000;

export const STORY_HEADLINE: CallHeadline = {
  text: "on the pricing page now",
  atMs: 22 * MINUTE,
};

export const STORY_MOMENTS: readonly CallMoment[] = [
  {
    id: "moment-mention",
    kind: "mention",
    atMs: 21 * MINUTE + 12_000,
    seq: 214,
    participantIdentity: "member:member-grace",
    name: "Grace Hopper",
    text: "Ada had the numbers on the annual plan, we should wait for her before we lock the tiers.",
    mentionedMemberId: CATCH_UP_SELF_MEMBER_ID,
  },
  {
    id: "moment-agreement-tiers",
    kind: "agreement",
    atMs: 19 * MINUTE + 40_000,
    seq: 188,
    participantIdentity: "member:member-sam",
    name: "Sam Altmore",
    text: "Let's go with three tiers and drop the starter plan from the page for now.",
    mentionedMemberId: null,
  },
  {
    id: "moment-promise-copy",
    kind: "promise",
    atMs: 18 * MINUTE + 5000,
    seq: 170,
    participantIdentity: "member:member-noor",
    name: "Noor Haddad",
    text: "I'll rewrite the comparison table copy before Thursday and send it round.",
    mentionedMemberId: null,
  },
  {
    id: "moment-agreement-trial",
    kind: "agreement",
    atMs: 15 * MINUTE + 30_000,
    seq: 142,
    participantIdentity: "guest:guest-priya",
    name: "Priya from Northwind",
    text: "So we agree the trial stays at thirty days for design partners, no card up front.",
    mentionedMemberId: null,
  },
  {
    id: "moment-promise-invoice",
    kind: "promise",
    atMs: 12 * MINUTE + 50_000,
    seq: 118,
    participantIdentity: "member:member-grace",
    name: "Grace Hopper",
    text: "I can take the invoice template and get it in front of finance this week.",
    mentionedMemberId: null,
  },
];

export const STORY_NOTE_FOR_YOU: CallMoment = {
  id: "moment-note",
  kind: "note",
  atMs: 20 * MINUTE + 30_000,
  seq: 201,
  participantIdentity: "member:member-sam",
  name: "Sam Altmore",
  text: "Note for Ada: finance wants the annual numbers by Friday.",
  mentionedMemberId: CATCH_UP_SELF_MEMBER_ID,
};

const toLine = (moment: CallMoment): CallCatchUpLine => ({
  id: moment.id,
  kind: moment.kind,
  text: moment.text,
  name: moment.name,
  atMs: moment.atMs,
  seq: moment.seq,
  mine: moment.mentionedMemberId === CATCH_UP_SELF_MEMBER_ID,
});

const STORY_LINES = STORY_MOMENTS.map(toLine);

export const CATCH_UP_FIXTURES = {
  headlineOnly: { headline: STORY_HEADLINE, lines: [], listened: true },
  oneLine: { headline: STORY_HEADLINE, lines: STORY_LINES.slice(1, 2), listened: true },
  threeLines: { headline: STORY_HEADLINE, lines: STORY_LINES.slice(0, 3), listened: true },
  fiveLines: { headline: STORY_HEADLINE, lines: STORY_LINES, listened: true },
  noteForYou: {
    headline: STORY_HEADLINE,
    lines: [toLine(STORY_NOTE_FOR_YOU), ...STORY_LINES.slice(0, 4)],
    listened: true,
  },
  nothingMissed: { headline: null, lines: [], listened: true },
  notListened: { headline: null, lines: [], listened: false },
} satisfies Record<string, CallCatchUp>;

const QUIET = { echoes: [], agenda: null, doIts: [], offRecordSince: null } as const;

export const LIVE_FIXTURES = {
  headlineOnly: { listener: "listening", ...QUIET, headline: STORY_HEADLINE, moments: [] },
  oneLine: {
    listener: "listening",
    ...QUIET,
    headline: STORY_HEADLINE,
    moments: STORY_MOMENTS.slice(1, 2),
  },
  threeLines: {
    listener: "listening",
    ...QUIET,
    headline: STORY_HEADLINE,
    moments: STORY_MOMENTS.slice(0, 3),
  },
  fiveLines: {
    listener: "listening",
    ...QUIET,
    headline: STORY_HEADLINE,
    moments: STORY_MOMENTS,
  },
  noteForYou: {
    listener: "listening",
    ...QUIET,
    headline: STORY_HEADLINE,
    moments: [...STORY_MOMENTS, STORY_NOTE_FOR_YOU],
  },
  stillOpenOnly: {
    listener: "listening",
    ...QUIET,
    agenda: STORY_AGENDA.open,
    headline: null,
    moments: [],
  },
  fiveLinesStillOpen: {
    listener: "listening",
    ...QUIET,
    agenda: STORY_AGENDA.oneCovered,
    headline: STORY_HEADLINE,
    moments: STORY_MOMENTS,
  },
  allCovered: {
    listener: "listening",
    ...QUIET,
    agenda: STORY_AGENDA.allCovered,
    headline: null,
    moments: [],
  },
  nothingMissed: { listener: "listening", ...QUIET, headline: null, moments: [] },
  notListened: { listener: "down", ...QUIET, headline: null, moments: [] },
} satisfies Record<string, CallLiveState>;
