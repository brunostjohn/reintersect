import type { CallRelated } from "@reintersect/backend/schema";
import type {
  CallDoIt,
  CallDoItState,
  CallLiveItem,
  CallReassignTarget,
} from "$lib/components/calls/types";
import type { CallContext } from "./types";
import { ECHO_REQUESTS } from "$lib/components/calls/echo/echoFixtures";
import { STORY_DO_ITS } from "$lib/components/calls/stories/liveFixtures";

const DAY_MS = 86_400_000;

const RECAP = "/circles/launch/conversation/post-story/call/call-previous/summary";

const utcMidnight = (offsetDays: number) => {
  const today = new Date();

  return Date.UTC(today.getUTCFullYear(), today.getUTCMonth(), today.getUTCDate() + offsetDays);
};

const localAt = (offsetDays: number, hour: number) => {
  const today = new Date();

  return new Date(
    today.getFullYear(),
    today.getMonth(),
    today.getDate() + offsetDays,
    hour,
  ).getTime();
};

export const STORY_VIEWER_MEMBER_ID = "self";

export const STORY_RELATED: readonly CallRelated[] = [
  {
    id: "related-decision",
    kind: "decision",
    title: "File the R&D claim in October, once the accountant has the spend spreadsheet",
    quote: "Let's file the R&D claim in October, after the accountant has the spend spreadsheet.",
    circleName: "Co-Founders",
    circleEmoji: "🧭",
    permalink: "/circles/co-founders/conversation/post-rd#decision",
    at: Date.now() - 6 * DAY_MS,
  },
  {
    id: "related-commitment",
    kind: "commitment",
    title: "Fabia sends the R&D spend spreadsheet",
    quote: "I'll send the spend spreadsheet over by Friday so the accountant can start.",
    circleName: "Co-Founders",
    circleEmoji: "🧭",
    permalink: `${RECAP}?source=citation&segment=18`,
    at: Date.now() - 4 * DAY_MS,
  },
  {
    id: "related-conversation",
    kind: "conversation",
    title: "R&D spend",
    quote: "Where the receipts and the payroll split for the grant live.",
    circleName: "Co-Founders",
    circleEmoji: "🧭",
    permalink: "/circles/co-founders/conversation/post-rd-spend",
    at: Date.now() - 12 * DAY_MS,
  },
  {
    id: "related-reply",
    kind: "reply",
    title: "Grant timeline",
    quote: "The accountant needs sign-off from both directors before anything gets filed.",
    circleName: "Finance",
    circleEmoji: "💶",
    permalink: "/circles/finance/conversation/post-grant#reply-reply-4",
    at: Date.now() - 2 * DAY_MS,
  },
  {
    id: "related-call",
    kind: "call",
    title: "Grant prep",
    quote: null,
    circleName: null,
    circleEmoji: null,
    permalink: `${RECAP}?source=citation&segment=9`,
    at: null,
  },
];

export const STORY_TOPICS = ["R&D grant sign-off", "calls launch"];

export const STORY_CONTEXT: CallContext = {
  settled: {
    decisions: [
      {
        kind: "decision",
        decisionId: "decision-1",
        postId: "post-9",
        teamSlug: "platform",
        title: "Billing moves to the platform circle in March",
        permalink: "/circles/platform/conversation/post-9",
      },
      {
        kind: "call",
        memoryId: "memory-decision-1",
        callId: "call-previous",
        title: "Ship the onboarding checklist behind a flag",
        permalink: `${RECAP}?source=citation&segment=14`,
        decidedOn: Date.now() - 3 * DAY_MS,
        sourceLabel: "Call · Beta readiness · 12:04",
        quote:
          "Let's put the checklist behind a flag so we can turn it on for the design partners first.",
      },
      {
        kind: "decision",
        decisionId: "decision-2",
        postId: "post-12",
        teamSlug: "platform",
        title: "Dunning emails keep sending from the notification service",
        permalink: "/circles/platform/conversation/post-12",
      },
      {
        kind: "call",
        memoryId: "memory-decision-2",
        callId: "call-older",
        title: "Pricing page copy is frozen until the beta opens",
        permalink: `${RECAP}?source=citation&segment=31`,
        decidedOn: Date.now() - 9 * DAY_MS,
        sourceLabel: "Call · Pricing sync · 24:40",
        quote: null,
      },
    ],
    owners: [
      {
        memberId: "self",
        name: "Ada Lovelace",
        fact: "Owns the beta invite list and the design partner calls",
        memoryId: "memory-owner-1",
      },
      {
        memberId: "story-1",
        name: "Grace Hopper",
        fact: "Keeps the pricing page and the plan copy in step with billing",
        memoryId: "memory-owner-2",
      },
    ],
  },
  open: [
    {
      memoryId: "memory-open-1",
      memberId: "story-1",
      name: "Grace Hopper",
      text: "Grace Hopper: send the partner brief to Northwind",
      dueAt: utcMidnight(1),
      permalink: `${RECAP}?source=citation&segment=22`,
      sourceLabel: "Call · Beta readiness · 18:12",
      quote:
        "I'll send the partner brief to Northwind by tomorrow, it just needs the pricing table.",
    },
    {
      memoryId: "memory-open-2",
      memberId: "self",
      name: "Ada Lovelace",
      text: "Ada Lovelace: write up the invite order for the first twenty teams",
      dueAt: null,
      permalink: `${RECAP}?source=citation&segment=40`,
      sourceLabel: "Call · Beta readiness · 31:55",
      quote: "I can write up who gets invited first, probably the twenty teams from the waitlist.",
    },
    {
      memoryId: "memory-open-3",
      memberId: "story-2",
      name: "Alan Turing",
      text: "Alan Turing: check the import limits with the Granola export",
      dueAt: utcMidnight(-2),
      permalink: null,
      sourceLabel: null,
      quote: null,
    },
  ],
  lastCall: {
    callId: "call-previous",
    title: "Beta readiness",
    endedAt: Date.now() - 3 * DAY_MS,
    headline: "Checklist ships behind a flag; partner brief goes out this week",
    permalink: RECAP,
    nextSteps: [
      {
        owner: "m1",
        text: "Write up the invite order for the first twenty teams",
        due: null,
        cites: ["s40", "s41"],
      },
      {
        owner: "m1",
        text: "Book the follow-up with Northwind once the brief lands",
        due: new Date(utcMidnight(4)).toISOString().slice(0, 10),
        cites: ["s52"],
      },
    ],
  },
  topics: STORY_TOPICS,
  related: STORY_RELATED,
};

export const STORY_CONTEXT_WITHOUT_LAST_CALL: CallContext = { ...STORY_CONTEXT, lastCall: null };

export const EMPTY_CONTEXT: CallContext = {
  settled: { decisions: [], owners: [] },
  open: [],
  lastCall: null,
  topics: [],
  related: [],
};

export const STORY_CONTEXT_RELATED_ONLY: CallContext = {
  ...EMPTY_CONTEXT,
  topics: STORY_TOPICS,
  related: STORY_RELATED,
};

export const STORY_CONTEXT_BACKGROUND_ONLY: CallContext = {
  ...STORY_CONTEXT,
  topics: [],
  related: [],
};

export const STORY_MIXED_DO_ITS: readonly CallDoIt[] = [
  { ...STORY_DO_ITS.running, echoId: ECHO_REQUESTS.deck.id, name: "Alan" },
  { ...STORY_DO_ITS.done, echoId: ECHO_REQUESTS.brief.id, name: "Fabia" },
];

const ADA = { identity: "member:self", name: "Ada Lovelace", memberId: "self" };
const GRACE = { identity: "member:story-1", name: "Grace Hopper", memberId: "story-1" };
const ALAN = { identity: "member:story-2", name: "Alan Turing", memberId: "story-2" };

const owned = (person: typeof ADA) => ({
  ownerParticipantId: `participant-${person.memberId}`,
  ownerIdentity: person.identity,
  ownerName: person.name,
  ownerMemberId: person.memberId,
});

const UNOWNED = {
  ownerParticipantId: null,
  ownerIdentity: null,
  ownerName: null,
  ownerMemberId: null,
} as const;

interface StoryItemOptions extends Partial<CallLiveItem> {
  readonly kind: CallLiveItem["kind"];
  readonly seq: number;
  readonly text: string;
  readonly quote: string;
}

const storyItem = ({ kind, seq, ...rest }: StoryItemOptions): CallLiveItem => ({
  id: `call-story_${kind}_${seq}`,
  kind,
  status: "open",
  seq,
  atMs: seq * 34_000,
  speakerIdentity: GRACE.identity,
  speakerName: GRACE.name,
  ...UNOWNED,
  addresseeMemberId: null,
  addresseeName: null,
  reachesAt: null,
  createdAt: Date.now() - (40 - seq) * 34_000,
  ...rest,
});

export const STORY_ITEMS = {
  note: storyItem({
    kind: "note",
    seq: 18,
    text: "Check out the calls feature before Thursday's demo",
    quote:
      "We should leave a note for Austin, he should check out the calls feature before the demo.",
    addresseeMemberId: "member-austin",
    addresseeName: "Austin",
    reachesAt: localAt(1, 8),
  }),
  noteLater: storyItem({
    kind: "note",
    seq: 6,
    text: "The pricing page needs the new tiers before the beta opens",
    quote: "Tell Fabia the pricing page needs the new tiers before the beta opens.",
    speakerIdentity: ALAN.identity,
    speakerName: ALAN.name,
    addresseeMemberId: "member-fabia",
    addresseeName: "Fabia",
    reachesAt: localAt(4, 8),
  }),
  mine: storyItem({
    kind: "action",
    seq: 24,
    text: "Get R&D sign-off from the accountant",
    quote: "I'll get the R&D sign-off from the accountant this week.",
    speakerIdentity: ADA.identity,
    speakerName: ADA.name,
    ...owned(ADA),
  }),
  theirs: storyItem({
    kind: "action",
    seq: 21,
    text: "Look into why notes don't reach the right person",
    quote: "Alan, can you look into why the notes aren't reaching the right person?",
    ...owned(ALAN),
  }),
  anyone: storyItem({
    kind: "action",
    seq: 14,
    text: "Book the follow-up with Northwind",
    quote: "Somebody needs to book the follow-up with Northwind.",
  }),
  ask: storyItem({
    kind: "ask",
    seq: 27,
    text: "Pull last month's churn by plan",
    quote: "Can someone pull last month's churn by plan before we decide?",
    speakerIdentity: ALAN.identity,
    speakerName: ALAN.name,
  }),
  agreement: storyItem({
    kind: "agreement",
    seq: 30,
    text: "Calls ship to everyone this week",
    quote: "Okay, so we agree calls ship to everyone this week.",
  }),
  long: storyItem({
    kind: "action",
    seq: 33,
    text: "Write up which design partners get the calls beta first, who tells them, and what the invite email says about transcripts and the recap going to guests",
    quote:
      "Grace, can you write up which design partners get it first and what the invite says about transcripts and recaps going to guests?",
    ...owned(GRACE),
  }),
  dismissed: storyItem({
    kind: "action",
    seq: 9,
    status: "dismissed",
    text: "Tell you what",
    quote: "I'll tell you what, let's move on.",
  }),
} satisfies Readonly<Record<string, CallLiveItem>>;

export const STORY_ITEM_LIST: readonly CallLiveItem[] = [
  STORY_ITEMS.agreement,
  STORY_ITEMS.ask,
  STORY_ITEMS.mine,
  STORY_ITEMS.theirs,
  STORY_ITEMS.note,
  STORY_ITEMS.anyone,
  STORY_ITEMS.dismissed,
];

export const STORY_REASSIGN_TARGETS: readonly CallReassignTarget[] = [ADA, GRACE, ALAN].map(
  ({ identity, name }) => ({ identity, name }),
);

const itemRun = (state: CallDoItState): CallDoIt => ({
  ...STORY_DO_ITS[state],
  echoId: STORY_ITEMS.ask.id,
  task: STORY_ITEMS.ask.text,
});

export const STORY_ITEM_DO_ITS: Readonly<Record<CallDoItState, CallDoIt>> = {
  running: itemRun("running"),
  done: itemRun("done"),
  failed: itemRun("failed"),
};
