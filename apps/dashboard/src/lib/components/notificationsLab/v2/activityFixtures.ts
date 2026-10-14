// i18n-ignore-file: storybook fixtures for the Activity surface
import type { LabStack } from "$lib/components/notificationsLab/types";
import type { ActivityItem } from "./types";
import { PRODUCT } from "$lib/components/notificationsLab/labFixtures";
import {
  AGENT_APPROVAL,
  AGENT_CHANGES,
  AGENT_DONE,
  AGENT_FAILED,
  AGENT_SHARED,
  APP_ASSIGNED,
  CALL_SOON_STACK,
  CLAUDE,
  DECISION,
  INTEGRATION,
  PROMISE_MINE,
} from "$lib/components/notificationsLab/sourceFixtures";
import {
  DEPLOY_QUEUE,
  PG_POOL,
  RATE_LIMITS,
  SDK_RELEASE,
  WEBHOOKS_AGREED,
} from "./backendFixtures";
import {
  ANA,
  ANA_ASK,
  ANA_EVENTS,
  ANA_MESSAGES,
  APPROVAL_TRANSCRIPT,
  CHANGELOG_TRANSCRIPT,
  CHANGES_TRANSCRIPT,
  FAILED_TRANSCRIPT,
  MAYA,
  SHARED_ASKS_TRANSCRIPT,
  SHARED_QUESTION,
  SHARED_TRANSCRIPT,
} from "./threadFixtures";

const preview = (stack: LabStack): ActivityItem => ({ stack, target: { kind: "preview" } });

const CALL_SOON: ActivityItem = preview({
  ...CALL_SOON_STACK,
  people: [MAYA],
  events: [
    {
      kind: "item",
      id: "v2-cs1",
      text: "Maya scheduled it for 9:30 and invited 3 people.",
      at: "Mon",
    },
    { kind: "item", id: "v2-cs2", text: "Moved to 10:30.", at: "8:02" },
  ],
});

const APPROVAL: ActivityItem = {
  stack: AGENT_APPROVAL,
  target: { kind: "agent", transcript: APPROVAL_TRANSCRIPT },
};

const ANA_DM: ActivityItem = {
  stack: {
    id: "v2-dm-ana",
    subject: { kind: "dm" },
    tier: "needsYou",
    reason: { kind: "direct", person: ANA },
    circle: null,
    title: ANA.name,
    titleByMachine: false,
    whereItStands: null,
    lead: null,
    people: [ANA],
    events: ANA_EVENTS,
    newCount: 3,
    updatedAt: "9:52",
    primary: "reply",
    state: "new",
  },
  target: { kind: "dm", partner: ANA, messages: ANA_MESSAGES, messageId: ANA_ASK },
};

const CHANGES: ActivityItem = {
  stack: { ...AGENT_CHANGES, people: [CLAUDE] },
  target: { kind: "agent", transcript: CHANGES_TRANSCRIPT },
};

const FAILED: ActivityItem = {
  stack: AGENT_FAILED,
  target: { kind: "agent", transcript: FAILED_TRANSCRIPT },
};

export const NEEDS_YOU: ReadonlyArray<ActivityItem> = [
  CALL_SOON,
  RATE_LIMITS,
  ANA_DM,
  WEBHOOKS_AGREED,
  APPROVAL,
  CHANGES,
  FAILED,
  preview(INTEGRATION),
  preview(PROMISE_MINE),
];

const SHARED_STACK: LabStack = {
  ...AGENT_SHARED,
  reason: { kind: "agentShared", person: MAYA },
  people: [MAYA, CLAUDE],
  events: [
    {
      kind: "message",
      id: "v2-sh1",
      person: MAYA,
      text: "Kai, adding you so you can check the plan mapping.",
      at: "8:30",
    },
  ],
};

const SHARED: ActivityItem = {
  stack: SHARED_STACK,
  target: { kind: "agent", transcript: SHARED_TRANSCRIPT },
};

export const SHARED_ASKS: ActivityItem = {
  stack: {
    ...SHARED_STACK,
    subject: { kind: "agentChat", agent: "claudeCode", run: "question", shared: true },
    tier: "needsYou",
    reason: { kind: "agentQuestion", agent: CLAUDE.name },
    lead: SHARED_QUESTION,
    newCount: 2,
    updatedAt: "10:44",
    primary: "answer",
    events: [
      ...SHARED_STACK.events,
      { kind: "run", id: "v2-sh2", person: CLAUDE, text: SHARED_QUESTION, at: "10:44" },
    ],
  },
  target: { kind: "agent", transcript: SHARED_ASKS_TRANSCRIPT },
};

const RECAP: ActivityItem = {
  stack: {
    id: "v2-recap",
    subject: { kind: "call", live: false },
    tier: "worthKnowing",
    reason: { kind: "callSummary" },
    circle: PRODUCT,
    title: "Importer launch plan",
    titleByMachine: false,
    whereItStands: "The importer launches Thursday at ten percent. Sam owns the retry telemetry.",
    lead: null,
    people: [MAYA],
    events: [
      { kind: "item", id: "v2-rc1", text: "Live for 24 minutes with 3 people.", at: "Mon" },
      {
        kind: "call",
        id: "v2-rc2",
        title: "Recap",
        text: "Topics, decisions and action items.",
        at: "7:40",
      },
    ],
    newCount: 1,
    updatedAt: "7:40",
    primary: "readRecap",
    state: "new",
  },
  target: { kind: "recap" },
};

const DECIDED: ActivityItem = preview({
  ...DECISION,
  reason: { kind: "decided", person: MAYA },
  people: [MAYA],
  events: DECISION.events.map((event) =>
    event.kind === "message" ? { ...event, person: MAYA } : event,
  ),
});

export const WORTH_KNOWING: ReadonlyArray<ActivityItem> = [
  DEPLOY_QUEUE,
  PG_POOL,
  preview(APP_ASSIGNED),
  SDK_RELEASE,
  SHARED,
  { stack: AGENT_DONE, target: { kind: "agent", transcript: CHANGELOG_TRANSCRIPT } },
  DECIDED,
  RECAP,
];
