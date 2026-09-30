import type { CallDoIt } from "$lib/components/calls/types";
import type { CallContext } from "./types";
import { ECHO_REQUESTS } from "$lib/components/calls/echo/echoFixtures";
import { STORY_DO_ITS } from "$lib/components/calls/stories/liveFixtures";

const DAY_MS = 86_400_000;

const RECAP = "/circles/launch/conversation/post-story/call/call-previous/summary";

const utcMidnight = (offsetDays: number) => {
  const today = new Date();

  return Date.UTC(today.getUTCFullYear(), today.getUTCMonth(), today.getUTCDate() + offsetDays);
};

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
};

export const STORY_CONTEXT_WITHOUT_LAST_CALL: CallContext = { ...STORY_CONTEXT, lastCall: null };

export const EMPTY_CONTEXT: CallContext = {
  settled: { decisions: [], owners: [] },
  open: [],
  lastCall: null,
};

export const STORY_MIXED_DO_ITS: readonly CallDoIt[] = [
  { ...STORY_DO_ITS.running, echoId: ECHO_REQUESTS.deck.id, name: "Alan" },
  { ...STORY_DO_ITS.done, echoId: ECHO_REQUESTS.brief.id, name: "Fabia" },
];
