import type { ConversationPhase } from "@reintersect/database/generatedClient";
import type { STORY_WRITER_PHASES } from "#stories/write/contract";

export type StatusCasePhase = (typeof STORY_WRITER_PHASES)[number];

export type StatusCaseAuthor = "ana" | "kai" | "lee";

export interface StatusCaseCard {
  readonly phase: ConversationPhase;
  readonly title: string;
  readonly line: string;
  readonly daysAgo: number;
}

export interface StatusCaseDecision {
  readonly title: string;
  readonly daysAgo: number;
}

export interface StatusCaseMessage {
  readonly author: StatusCaseAuthor;
  readonly text: string;
  readonly daysAgo: number;
}

export interface StatusCase {
  readonly id: string;
  readonly title: string;
  readonly emoji: string;
  readonly gold: ReadonlyArray<StatusCasePhase>;
  readonly waitingOn: ReadonlyArray<StatusCaseAuthor>;
  readonly cards: ReadonlyArray<StatusCaseCard>;
  readonly decisions: ReadonlyArray<StatusCaseDecision>;
  readonly messages: ReadonlyArray<StatusCaseMessage>;
}

const quiet = (title: string, line: string, daysAgo: number): StatusCaseCard => ({
  phase: "quiet",
  title,
  line,
  daysAgo,
});

export const STATUS_CASES: ReadonlyArray<StatusCase> = [
  {
    id: "positioning-quiet",
    title: "Brand positioning",
    emoji: "🧭",
    gold: ["discussing"],
    waitingOn: [],
    cards: [
      quiet("Homepage tagline", "Two tagline options were left open.", 18),
      quiet("Positioning against chat tools", "The team compared three angles.", 20),
      quiet("One-line pitch", "Kai drafted a pitch nobody picked.", 25),
    ],
    decisions: [],
    messages: [
      { author: "kai", text: "Should we lead with memory or with the shared inbox?", daysAgo: 18 },
      {
        author: "ana",
        text: "I still like the memory angle better for the homepage.",
        daysAgo: 19,
      },
    ],
  },
  {
    id: "search-quiet",
    title: "Search quality",
    emoji: "🔎",
    gold: ["discussing"],
    waitingOn: [],
    cards: [quiet("Search misses old threads", "People asked why old threads don't show.", 20)],
    decisions: [],
    messages: [
      {
        author: "lee",
        text: "Search can't find the thread from August about pricing.",
        daysAgo: 20,
      },
      {
        author: "kai",
        text: "Could be the index cutoff, worth a look at some point.",
        daysAgo: 21,
      },
    ],
  },
  {
    id: "agent-capabilities-decided",
    title: "Agent replies in chat",
    emoji: "🤖",
    gold: ["done", "doing"],
    waitingOn: [],
    cards: [
      {
        phase: "decided",
        title: "Agent replies inline",
        line: "The team decided agents reply inline.",
        daysAgo: 25,
      },
    ],
    decisions: [{ title: "Agents reply inline in the thread", daysAgo: 25 }],
    messages: [
      { author: "ana", text: "Inline replies are live for everyone now.", daysAgo: 22 },
      { author: "kai", text: "Nice, closing the old ticket.", daysAgo: 22 },
    ],
  },
  {
    id: "rollout-quiet-call",
    title: "Partner rollout",
    emoji: "🔗",
    gold: ["discussing"],
    waitingOn: [],
    cards: [quiet("Partner rollout plan", "The rollout order was talked through on a call.", 20)],
    decisions: [],
    messages: [
      { author: "lee", text: "On the call we went through which partners go first.", daysAgo: 20 },
      { author: "ana", text: "No order agreed yet, let's pick it next time.", daysAgo: 20 },
    ],
  },
  {
    id: "landing-doing",
    title: "New landing page",
    emoji: "🛬",
    gold: ["doing"],
    waitingOn: [],
    cards: [quiet("Landing page copy", "The copy was settled a while ago.", 30)],
    decisions: [],
    messages: [
      {
        author: "kai",
        text: "Opened the PR with the new hero section and pricing table.",
        daysAgo: 1,
      },
      {
        author: "ana",
        text: "Reviewing it now, the mobile layout needs one more pass.",
        daysAgo: 1,
      },
      { author: "kai", text: "Pushed the mobile fix, deploying to staging tonight.", daysAgo: 0 },
    ],
  },
  {
    id: "notifications-decided",
    title: "Notification digests",
    emoji: "🔔",
    gold: ["doing"],
    waitingOn: [],
    cards: [
      {
        phase: "decided",
        title: "Daily digest",
        line: "The team decided on one daily digest.",
        daysAgo: 39,
      },
    ],
    decisions: [
      { title: "Send one daily digest", daysAgo: 39 },
      { title: "Mute digests on weekends", daysAgo: 39 },
    ],
    messages: [
      { author: "lee", text: "The digest job is half built, templates are next.", daysAgo: 1 },
      { author: "kai", text: "I'll wire the weekend mute once the job lands.", daysAgo: 1 },
    ],
  },
  {
    id: "memo-discussing",
    title: "Investor update",
    emoji: "📝",
    gold: ["discussing"],
    waitingOn: [],
    cards: [quiet("Quarterly memo draft", "Ana shared a first outline.", 12)],
    decisions: [],
    messages: [
      { author: "ana", text: "Here's an outline for the memo, what would you cut?", daysAgo: 12 },
      { author: "lee", text: "I'd drop the hiring section and lead with revenue.", daysAgo: 12 },
    ],
  },
  {
    id: "feedback-quiet",
    title: "Pilot customer feedback",
    emoji: "🗣️",
    gold: ["discussing", "waiting"],
    waitingOn: ["lee"],
    cards: [quiet("Pilot feedback call", "The pilot team shared feedback on a call.", 11)],
    decisions: [],
    messages: [
      {
        author: "lee",
        text: "They want a weekly summary email before they roll out wider.",
        daysAgo: 11,
      },
      { author: "ana", text: "Can you ask them which team would try it first?", daysAgo: 11 },
    ],
  },
  {
    id: "model-integrations-doing",
    title: "Model provider support",
    emoji: "🧪",
    gold: ["doing"],
    waitingOn: [],
    cards: [],
    decisions: [],
    messages: [
      {
        author: "kai",
        text: "Adding the second provider behind the same adapter today.",
        daysAgo: 0,
      },
      { author: "kai", text: "Streaming works, retries are next.", daysAgo: 0 },
    ],
  },
  {
    id: "positioning-waiting",
    title: "Sales positioning",
    emoji: "🎯",
    gold: ["waiting", "doing"],
    waitingOn: ["ana"],
    cards: [
      {
        phase: "decided",
        title: "Sales deck story",
        line: "The team decided the deck leads with the shared memory.",
        daysAgo: 2,
      },
      {
        phase: "waiting",
        title: "Pricing page review",
        line: "Waiting on Ana to review the pricing page.",
        daysAgo: 4,
      },
    ],
    decisions: [
      { title: "Lead the deck with shared memory", daysAgo: 2 },
      { title: "Drop the per-seat slide", daysAgo: 2 },
    ],
    messages: [
      { author: "kai", text: "Deck is updated, Ana can you review the pricing page?", daysAgo: 4 },
      { author: "lee", text: "Sending the new deck to two prospects this week.", daysAgo: 2 },
    ],
  },
  {
    id: "editing-discussing",
    title: "Editor rough edges",
    emoji: "✏️",
    gold: ["discussing"],
    waitingOn: [],
    cards: [
      {
        phase: "discussing",
        title: "Mobile keyboard jumps",
        line: "People are working out why the keyboard jumps.",
        daysAgo: 4,
      },
    ],
    decisions: [],
    messages: [
      {
        author: "ana",
        text: "The keyboard still jumps when I tap a list item on mobile.",
        daysAgo: 4,
      },
      { author: "kai", text: "Could be the scroll anchor, not sure yet.", daysAgo: 4 },
    ],
  },
  {
    id: "pricing-decided-old",
    title: "Usage pricing",
    emoji: "💸",
    gold: ["doing", "done"],
    waitingOn: [],
    cards: [quiet("Usage tiers", "The tiers were picked in August.", 30)],
    decisions: [{ title: "Price by active seats", daysAgo: 60 }],
    messages: [
      { author: "lee", text: "Billing now charges by active seats.", daysAgo: 30 },
      { author: "ana", text: "Great, the old plans are gone from the site too.", daysAgo: 30 },
    ],
  },
  {
    id: "onboarding-decided-old",
    title: "Customer onboarding",
    emoji: "🚪",
    gold: ["doing", "done"],
    waitingOn: [],
    cards: [quiet("Onboarding checklist", "The checklist shipped.", 48)],
    decisions: [
      { title: "Onboard every customer with a call", daysAgo: 60 },
      { title: "Send the checklist on day one", daysAgo: 58 },
      { title: "Drop the trial extension", daysAgo: 55 },
      { title: "Track activation by first shared thread", daysAgo: 52 },
    ],
    messages: [
      { author: "kai", text: "The day one checklist goes out automatically now.", daysAgo: 48 },
    ],
  },
  {
    id: "demos-discussing",
    title: "Prospect demos",
    emoji: "🎬",
    gold: ["discussing", "waiting"],
    waitingOn: ["lee"],
    cards: [quiet("Demo script", "The demo script got a first pass.", 6)],
    decisions: [{ title: "Run demos on the shared workspace", daysAgo: 6 }],
    messages: [
      { author: "lee", text: "Two prospects asked for a trial after the demo.", daysAgo: 6 },
      { author: "ana", text: "Should trials be two weeks or a month?", daysAgo: 6 },
    ],
  },
  {
    id: "decisions-feature-decided",
    title: "Decision records",
    emoji: "⚖️",
    gold: ["doing", "done"],
    waitingOn: [],
    cards: [
      {
        phase: "decided",
        title: "Decision cards",
        line: "The team decided how decision cards look.",
        daysAgo: 10,
      },
    ],
    decisions: [
      { title: "Show decisions as cards in the thread", daysAgo: 10 },
      { title: "Let anyone reopen a decision", daysAgo: 10 },
      { title: "Keep a decision log per circle", daysAgo: 10 },
    ],
    messages: [
      { author: "kai", text: "Decision cards are shipped behind the flag.", daysAgo: 10 },
      { author: "ana", text: "Turning the flag on for everyone next week.", daysAgo: 10 },
    ],
  },
];
