// i18n-ignore-file: storybook fixtures for the real Home
import type { HomeBriefEvent } from "@reintersect/effect/schema";
import { templateHomeBriefSentences } from "@reintersect/effect/schema";
import { HOME_BRIEF_PHRASES } from "./homeBriefPhrases";
import {
  ADA,
  AWAY_ENDED_AT,
  AWAY_STARTED_AT,
  BACKEND,
  KAI,
  MAYA,
  MINUTE,
  MIRA,
  NOW,
  PRODUCT,
  THEO,
} from "./homeV2StoryCast";

export type HomeStoryBriefKind = "pending" | "ready" | "fallback" | "fallbackPlain";

const conversationSources = (post: string, circleId: string) => [
  { kind: "conversation", id: post, messageId: null, circleId },
];

const agentSources = (chat: string) => [
  { kind: "agentChat", id: chat, messageId: null, circleId: null },
];

const SENTENCES = [
  {
    id: "brief-agent-changelog",
    section: "agents",
    text: "Reintersect drafted the October changelog from 9 merged pull requests, grouped into Calls, Imports and Agents. It left the pricing change out until Thursday.",
    sure: true,
    citations: agentSources("chat-changelog"),
    participantIds: [KAI.id],
    messageCount: 2,
    messageIds: ["event-changelog-ask", "event-changelog-reply"],
    agentKind: "reintersect",
  },
  {
    id: "brief-agent-imports",
    section: "agents",
    text: "Claude Code split Slack imports into 50 MB chunks and opened a draft pull request for you to review.",
    sure: true,
    citations: agentSources("chat-imports"),
    participantIds: [MAYA.id],
    messageCount: 4,
    messageIds: ["event-imports-ask", "event-imports-reply"],
    agentKind: "claudeCode",
  },
  {
    id: "brief-agent-deploys",
    section: "agents",
    text: "Codex couldn't finish the flaky calls e2e fix. The sandbox ran out of time before the calls suite finished, so nothing changed.",
    sure: true,
    citations: agentSources("chat-e2e"),
    participantIds: [KAI.id],
    messageCount: 1,
    messageIds: ["event-e2e-reply"],
    agentKind: "codex",
  },
  {
    id: "brief-decided-pricing",
    section: "decided",
    text: "Maya made it a decision: the pricing page launches on Thursday 16 October, monthly stays at €12, and the annual discount waits until the partner brief is out.",
    sure: true,
    citations: conversationSources("post-pricing", PRODUCT.id),
    participantIds: [MAYA.id, THEO.id, ADA.id],
    messageCount: 14,
    messageIds: ["message-pricing-1", "message-pricing-2", "message-pricing-3"],
    agentKind: null,
  },
  {
    id: "brief-agreed-webhooks",
    section: "agreed",
    text: "Backend talked about retrying Fieldwork's webhooks with a longer backoff.",
    sure: false,
    citations: conversationSources("post-webhooks", BACKEND.id),
    participantIds: [ADA.id, MIRA.id],
    messageCount: 6,
    messageIds: ["message-webhooks-1", "message-webhooks-2"],
    agentKind: null,
  },
  {
    id: "brief-moved-sdk",
    section: "moved",
    text: "SDK 0.9 is being released. Theo is fixing an outdated README example before the tag.",
    sure: true,
    citations: conversationSources("post-sdk", BACKEND.id),
    participantIds: [THEO.id, MIRA.id],
    messageCount: 5,
    messageIds: ["message-sdk-1", "message-sdk-2"],
    agentKind: null,
  },
  {
    id: "brief-moved-recap",
    section: "moved",
    text: "The recap of the importer launch plan call is ready.",
    sure: true,
    citations: [{ kind: "call", id: "call-importer", messageId: null, circleId: PRODUCT.id }],
    participantIds: [MAYA.id, THEO.id],
    messageCount: 0,
    messageIds: [],
    agentKind: null,
  },
];

const TEMPLATE_EVENTS: ReadonlyArray<HomeBriefEvent> = [
  {
    _tag: "agentRun",
    id: "template-agent-changelog",
    conversationId: "chat-changelog",
    title: "October changelog draft",
    circleId: null,
    circleName: null,
    at: NOW - 250 * MINUTE,
    outcome: "finished",
    outcomeLine:
      "Drafted 9 entries from merged pull requests, grouped into Calls, Imports and Agents.",
    participantIds: [KAI.id],
    messageCount: 2,
    messageIds: ["event-changelog-ask", "event-changelog-reply"],
    agentKind: "reintersect",
  },
  {
    _tag: "agentRun",
    id: "template-agent-imports",
    conversationId: "chat-imports",
    title: "Chunked Slack imports",
    circleId: null,
    circleName: null,
    at: NOW - 340 * MINUTE,
    outcome: "changes",
    outcomeLine: "Opened PR #2104 in reintersect/reintersect.",
    participantIds: [MAYA.id],
    messageCount: 2,
    messageIds: ["event-imports-ask", "event-imports-reply"],
    agentKind: "claudeCode",
  },
  {
    _tag: "agentRun",
    id: "template-agent-e2e",
    conversationId: "chat-e2e",
    title: "Fix the flaky calls e2e",
    circleId: null,
    circleName: null,
    at: NOW - 410 * MINUTE,
    outcome: "failed",
    outcomeLine: "The sandbox ran out of time before the calls suite finished.",
    participantIds: [KAI.id],
    messageCount: 1,
    messageIds: ["event-e2e-reply"],
    agentKind: "codex",
  },
  {
    _tag: "decided",
    id: "template-decided-pricing",
    postId: "post-pricing",
    title: "Launch the pricing page on Thursday",
    circleId: PRODUCT.id,
    circleName: PRODUCT.name,
    at: NOW - 280 * MINUTE,
    actorName: MAYA.user.firstName,
    messageId: null,
    participantIds: [MAYA.id, THEO.id],
    messageCount: 14,
    messageIds: ["message-pricing-1", "message-pricing-2", "message-pricing-3"],
    agentKind: null,
  },
  {
    _tag: "agreed",
    id: "template-agreed-webhooks",
    postId: "post-webhooks",
    title: "Webhook retries for Fieldwork",
    circleId: BACKEND.id,
    circleName: BACKEND.name,
    at: NOW - 190 * MINUTE,
    messageId: null,
    participantIds: [ADA.id, MIRA.id],
    messageCount: 6,
    messageIds: ["message-webhooks-1", "message-webhooks-2"],
    agentKind: null,
  },
  {
    _tag: "moved",
    id: "template-moved-sdk",
    postId: "post-sdk",
    title: "SDK 0.9 release",
    circleId: BACKEND.id,
    circleName: BACKEND.name,
    at: NOW - 110 * MINUTE,
    phase: "doing",
    messageId: null,
    participantIds: [THEO.id],
    messageCount: 5,
    messageIds: ["message-sdk-1", "message-sdk-2"],
    agentKind: null,
  },
];

const withoutOutcomeLine = (event: HomeBriefEvent): HomeBriefEvent =>
  event._tag === "agentRun" ? { ...event, outcomeLine: null } : event;

const SENTENCES_BY_KIND: Readonly<Record<HomeStoryBriefKind, ReadonlyArray<unknown>>> = {
  pending: [],
  ready: SENTENCES,
  fallback: templateHomeBriefSentences(TEMPLATE_EVENTS, HOME_BRIEF_PHRASES),
  fallbackPlain: templateHomeBriefSentences(
    TEMPLATE_EVENTS.map(withoutOutcomeLine),
    HOME_BRIEF_PHRASES,
  ),
};

export const homeStoryBrief = (kind: HomeStoryBriefKind) => ({
  id: "brief_member-story_window",
  memberId: KAI.id,
  windowStartedAt: AWAY_STARTED_AT,
  windowEndedAt: AWAY_ENDED_AT,
  status: kind === "pending" ? "pending" : "ready",
  sentences: SENTENCES_BY_KIND[kind],
  fallback: kind === "fallback" || kind === "fallbackPlain",
  useful: null,
});
