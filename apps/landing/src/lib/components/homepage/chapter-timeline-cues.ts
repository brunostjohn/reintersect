import type { Timeline } from "./chapter-timeline-shared";
import type { ChapterId } from "./types";
import {
  AGENT_OPENING,
  AGENT_RESPONSE,
  AGENT_RESULT,
} from "$lib/components/homepage/product/agent-fixtures";
import { messageStreamDuration } from "$lib/components/homepage/product/message-stream";
import {
  AGENT_MESSAGE_REVEAL_MS,
  AGENT_ROW_REVEAL_MS,
  AGENT_STATUS_REVEAL_MS,
  buildTimeline,
  DECISION_ACTIONS_REVEAL_MS,
  DECISION_REVEAL_MS,
  DECISION_RUN_REVEAL_MS,
  OVERVIEW_LEAD_IN_MS,
  PANE_REVEAL_MS,
  RELATED_REVEAL_MS,
} from "./chapter-timeline-shared";

export const DISCUSS_TIMELINE = buildTimeline([
  {
    id: "overview",
    duration: OVERVIEW_LEAD_IN_MS,
    readHoldMs: 1800,
    focusTarget: "draft-focus",
  },
  {
    id: "relatedOpen",
    duration: RELATED_REVEAL_MS,
    readHoldMs: 1600,
    focusTarget: "similar",
  },
  {
    id: "sourceOpen",
    duration: RELATED_REVEAL_MS,
    readHoldMs: 2400,
    focusTarget: "source-quote",
    spotlight: true,
  },
  {
    id: "composeReturn",
    duration: RELATED_REVEAL_MS,
    readHoldMs: 1000,
    focusTarget: "draft-focus",
  },
  { id: "post", duration: AGENT_MESSAGE_REVEAL_MS, readHoldMs: 800 },
  {
    id: "reply1",
    duration: AGENT_MESSAGE_REVEAL_MS,
    readHoldMs: 2800,
    focusTarget: "reply-design",
  },
  {
    id: "reply2",
    duration: AGENT_MESSAGE_REVEAL_MS,
    readHoldMs: 2500,
    focusTarget: "reply-subreply",
  },
  {
    id: "reply3",
    duration: AGENT_MESSAGE_REVEAL_MS,
    readHoldMs: 2700,
    focusTarget: "reply-engineering",
  },
  {
    id: "reply4",
    duration: AGENT_MESSAGE_REVEAL_MS,
    readHoldMs: 2700,
    focusTarget: "reply-product",
  },
]);

export const DECIDE_TIMELINE = buildTimeline([
  { id: "overview", duration: OVERVIEW_LEAD_IN_MS, readHoldMs: 0 },
  { id: "resolve", duration: DECISION_RUN_REVEAL_MS, readHoldMs: 0, beat: true },
  { id: "gathering", duration: 700, readHoldMs: 0 },
  { id: "extracting", duration: 600, readHoldMs: 0 },
  { id: "composing", duration: 700, readHoldMs: 0 },
  {
    id: "published",
    duration: DECISION_REVEAL_MS + DECISION_ACTIONS_REVEAL_MS,
    readHoldMs: 4000,
    focusTarget: "decision",
  },
]);

export const REMEMBER_TIMELINE = buildTimeline([
  { id: "overview", duration: OVERVIEW_LEAD_IN_MS, readHoldMs: 0 },
  {
    id: "context",
    duration: AGENT_MESSAGE_REVEAL_MS,
    readHoldMs: 2600,
    focusTarget: "context-claim",
  },
  {
    id: "cite",
    duration: AGENT_MESSAGE_REVEAL_MS,
    readHoldMs: 2300,
    focusTarget: "citation-popover",
  },
  {
    id: "sourceOpen",
    duration: RELATED_REVEAL_MS,
    readHoldMs: 2400,
    focusTarget: "source-quote",
  },
  {
    id: "sourceReturn",
    duration: RELATED_REVEAL_MS,
    readHoldMs: 500,
    focusTarget: "context-claim",
  },
  {
    id: "clarification",
    duration: AGENT_MESSAGE_REVEAL_MS,
    readHoldMs: 2700,
    focusTarget: "reply-clarification",
  },
  {
    id: "menu",
    duration: AGENT_MESSAGE_REVEAL_MS,
    readHoldMs: 500,
    focusTarget: "decision-menu",
  },
  { id: "updating", duration: 500, readHoldMs: 0 },
  { id: "updateChecks", duration: 400, readHoldMs: 0 },
  { id: "updateCompose", duration: 500, readHoldMs: 0 },
  {
    id: "newDecision",
    duration: DECISION_REVEAL_MS,
    readHoldMs: 2600,
    focusTarget: "updated-clause",
  },
  { id: "settle", duration: 1700, readHoldMs: 0 },
]);

export const BUILD_TIMELINE = buildTimeline([
  { id: "overview", duration: OVERVIEW_LEAD_IN_MS, readHoldMs: 0 },
  {
    id: "execute",
    duration: AGENT_STATUS_REVEAL_MS,
    readHoldMs: 500,
    focusTarget: "agent-card",
  },
  {
    id: "agentReading",
    duration: AGENT_STATUS_REVEAL_MS,
    readHoldMs: 600,
    focusTarget: "agent-card",
  },
  { id: "agentOpen", duration: PANE_REVEAL_MS, readHoldMs: 0, focusTarget: "agent-activity" },
  {
    id: "assistant",
    duration: AGENT_MESSAGE_REVEAL_MS,
    readHoldMs: 500,
    focusTarget: "agent-activity",
    contentReadyMs: messageStreamDuration(AGENT_OPENING),
  },
  { id: "read", duration: 200, readHoldMs: 0, focusTarget: "agent-activity" },
  { id: "repository", duration: 200, readHoldMs: 0, focusTarget: "agent-activity" },
  { id: "file", duration: 200, readHoldMs: 600, focusTarget: "agent-activity" },
  { id: "leo", duration: AGENT_ROW_REVEAL_MS, readHoldMs: 1400, focusTarget: "agent-leo" },
  { id: "sam", duration: 300, readHoldMs: 1300, focusTarget: "agent-leo" },
  { id: "reaction", duration: 300, readHoldMs: 300, focusTarget: "agent-leo", beat: false },
  {
    id: "response",
    duration: AGENT_MESSAGE_REVEAL_MS,
    readHoldMs: 1100,
    focusTarget: "agent-leo",
    contentReadyMs: messageStreamDuration(AGENT_RESPONSE),
  },
  { id: "edit", duration: 300, readHoldMs: 300, focusTarget: "agent-edit" },
  { id: "testFile", duration: 300, readHoldMs: 300, focusTarget: "agent-edit" },
  { id: "command", duration: 300, readHoldMs: 300, focusTarget: "agent-edit" },
  { id: "terminal", duration: 300, readHoldMs: 700, focusTarget: "agent-edit" },
  {
    id: "result",
    duration: 300,
    readHoldMs: 1000,
    focusTarget: "agent-edit",
    contentReadyMs: messageStreamDuration(AGENT_RESULT),
  },
  { id: "download", duration: 300, readHoldMs: 600, focusTarget: "agent-edit" },
  { id: "pullRequest", duration: 300, readHoldMs: 500, focusTarget: "pull-request" },
  {
    id: "githubCredit",
    duration: PANE_REVEAL_MS,
    readHoldMs: 4000,
    focusTarget: "github-credit",
    spotlight: true,
  },
  { id: "return", duration: PANE_REVEAL_MS, readHoldMs: 1000, focusTarget: "agent-card" },
]);

export const TIMELINES: Readonly<Record<ChapterId, Timeline>> = {
  discuss: DISCUSS_TIMELINE,
  decide: DECIDE_TIMELINE,
  remember: REMEMBER_TIMELINE,
  build: BUILD_TIMELINE,
};
