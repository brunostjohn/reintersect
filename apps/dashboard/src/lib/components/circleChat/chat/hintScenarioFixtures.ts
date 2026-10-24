// i18n-ignore-file: story fixture content standing in for chat messages and Reintersect's hints
import type { ChatReplyHint } from "$lib/components/circleChat/types";
import type { CitedOptions } from "$lib/story/chatPlayground/chatRowFixtures";
import type { ChatScenario } from "./chatScenarioFixtures";
import { STORY_PERSON } from "$lib/components/circleChat/machine/machineStoryFixtures";
import { citedMessage } from "$lib/components/circleChat/rowLabels";
import { citedRow } from "$lib/story/chatPlayground/chatRowFixtures";
import { CHAT_STORY_NOW, message, reaction, STORY_LABELS, STORY_PEOPLE } from "./chatStoryFixtures";

const { ADA, KAI, MIRA, THEO } = STORY_PEOPLE;
const { VENDOR } = STORY_LABELS;

const DAY_MS = 86_400_000;

const CIRCLE = "https://app.reintersect.com/circles/launch";

const APP = `${CIRCLE}/conversation`;

export const HINT_ARRIVING_ID = "kai-digest";

export const HINT_LONG_ID = "mira-vendor";

export const HINT_LONG_SOURCE_ID = "ada-renewal";

export const HINT_SHORT_SOURCE_ID = "kai-invoice";

const STORY_VIEWER = "hint-story";

const LONG_SOURCE: CitedOptions = {
  id: HINT_LONG_SOURCE_ID,
  person: STORY_PERSON.ada,
  text: "Signed the status page renewal. Looked at Instatus and Better Stack too, but we're staying because the incident integrations are already wired up and nobody wants to redo the on-call routing. If the price goes up again next year we compare properly before renewing, not just roll it over.",
  createdAt: CHAT_STORY_NOW - 200 * DAY_MS,
};

const SHORT_SOURCE: CitedOptions = {
  id: HINT_SHORT_SOURCE_ID,
  person: STORY_PERSON.kai,
  text: "invoice is up 20%",
  createdAt: CHAT_STORY_NOW - 9 * DAY_MS,
};

const sourceMessage = (options: CitedOptions) => citedMessage(citedRow(options), STORY_VIEWER);

const DIGEST_HINT: ChatReplyHint = {
  id: "hint-digest",
  answer:
    "Four hours. It moved up from one hour after the pricing call, so the morning digest catches everything sent overnight.",
  citations: [
    {
      kind: "decision",
      decisionId: "decision-digest",
      postId: "post-digest",
      teamSlug: "launch",
      title: "Digest windows are four hours",
      permalink: `${APP}/post-digest`,
    },
    {
      kind: "memory",
      memoryId: "memory-digest-call",
      memoryKind: "decision",
      text: "Mira said the four hour window keeps the morning digest to one email.",
      recordedOn: CHAT_STORY_NOW - 6 * DAY_MS,
      sourceLabel: "Call · Pricing sync · 14:02",
      permalink: `${APP}/post-digest/call/call-pricing-sync/summary?source=citation&segment=31`,
    },
    {
      kind: "memory",
      memoryId: "memory-digest-owner",
      memoryKind: "work_state",
      text: "Mira owns the digest settings.",
      recordedOn: CHAT_STORY_NOW - 3 * DAY_MS,
      sourceLabel: null,
      permalink: null,
    },
  ],
  messages: new Map(),
};

const VENDOR_HINT: ChatReplyHint = {
  id: "hint-vendor",
  answer:
    "Ada signed last year's renewal in March after comparing three vendors. The team stayed because the incident integrations were already wired up, and agreed to look again before this renewal if the price went up. It went up by about a fifth this year, going by the invoice Kai forwarded to finance, so the look again part is due now.",
  citations: [
    {
      kind: "decision",
      decisionId: "decision-vendor",
      postId: "post-vendor-2025",
      teamSlug: "launch",
      title: "Stay with the current status page vendor for 2026",
      permalink: `${APP}/post-vendor-2025`,
    },
    {
      kind: "memory",
      memoryId: "memory-vendor-renewal",
      memoryKind: "commitment",
      text: "Ada will compare vendors again before the next renewal if the price goes up.",
      recordedOn: CHAT_STORY_NOW - 200 * DAY_MS,
      sourceLabel: "Status page renewal",
      permalink: `${APP}/post-vendor-2025`,
    },
    {
      kind: "memory",
      memoryId: "memory-vendor-compared",
      memoryKind: "decision",
      text: "Ada compared three vendors before signing last year's renewal.",
      recordedOn: CHAT_STORY_NOW - 200 * DAY_MS,
      sourceLabel: "Reply",
      permalink: `${CIRCLE}#chat-${HINT_LONG_SOURCE_ID}`,
    },
    {
      kind: "memory",
      memoryId: "memory-vendor-invoice",
      memoryKind: "work_state",
      text: "This year's status page invoice is up about a fifth.",
      recordedOn: CHAT_STORY_NOW - 9 * DAY_MS,
      sourceLabel: "Reply",
      permalink: `${APP}/post-vendor-2025#reply-${HINT_SHORT_SOURCE_ID}`,
    },
  ],
  messages: new Map([
    ["memory-vendor-compared", sourceMessage(LONG_SOURCE)],
    ["memory-vendor-invoice", sourceMessage(SHORT_SOURCE)],
  ]),
};

const STANDUP = message({
  id: "ada-standup",
  author: ADA,
  minutes: 52,
  text: ["standup moved to 10:30 today"],
});

const THEO_DIGEST = message({
  id: "theo-digest",
  author: THEO,
  minutes: 46,
  text: ["yeah I think Mira bumped it last week"],
  reactions: [reaction({ emoji: "👍", by: [KAI] })],
});

const KAI_OFFICE = message({
  id: "kai-office",
  author: KAI,
  minutes: 12,
  text: ["anyone know if the office is open on friday?"],
});

const askDigest = (hint?: ChatReplyHint) =>
  message({
    id: HINT_ARRIVING_ID,
    author: KAI,
    minutes: 48,
    filing: { kind: "pending" },
    text: ["wait, how long is the digest window now? I thought we said an hour"],
    hint,
  });

const askVendor = (hint?: ChatReplyHint) =>
  message({
    id: HINT_LONG_ID,
    author: MIRA,
    minutes: 30,
    conversation: VENDOR,
    text: ["are we renewing the status page or switching? who signed it last year?"],
    hint,
  });

export const HINTS_SCENARIO: ChatScenario = {
  starts: [HINT_LONG_ID],
  rows: [STANDUP, askDigest(DIGEST_HINT), THEO_DIGEST, askVendor(VENDOR_HINT), KAI_OFFICE],
};

export const HINTS_UNANSWERED_SCENARIO: ChatScenario = {
  starts: [HINT_LONG_ID],
  rows: [STANDUP, askDigest(), THEO_DIGEST, askVendor(), KAI_OFFICE],
};

export const hintsArrived = (arrived: boolean): ChatScenario =>
  arrived
    ? HINTS_SCENARIO
    : {
        ...HINTS_SCENARIO,
        rows: [STANDUP, askDigest(), THEO_DIGEST, askVendor(VENDOR_HINT), KAI_OFFICE],
      };
