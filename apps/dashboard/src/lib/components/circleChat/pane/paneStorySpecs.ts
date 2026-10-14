// i18n-ignore-file: storybook fixtures
import type { ConversationSpec } from "./paneStoryFixtures";
import { defineScript, STUCK_AGREED, WAITING_ON_KAI } from "@reintersect/chat-structuring";
import { memberIdOf } from "$lib/story/chatPlayground/chatRowFixtures";

export const BACKEND = defineScript(WAITING_ON_KAI);

export const PLATFORM = defineScript(STUCK_AGREED);

export const STORY_VIEWER = memberIdOf("kai");

export const STORY_NOW = Date.parse(BACKEND.startAt) + 6 * 3_600_000;

export const STORY_READ_THROUGH = Date.parse(BACKEND.startAt) + 2 * 3_600_000;

export const WAITING_ON_YOU: ConversationSpec = {
  script: BACKEND,
  key: "rate-limits",
  titleSource: "machine",
  whereStands: "Bramble is blocked until Kai confirms the per-key rate limit.",
  until: "w067",
  changes: [{ after: "w006", to: "waiting", waitingOn: ["kai"], why: "w006" }],
};

export const WAITING_FOR_ANSWER: ConversationSpec = {
  script: BACKEND,
  key: "pg-pool",
  titleSource: "machine",
  whereStands: "Juno asked the room whether Railway Postgres has pgbouncer built in.",
  until: "w017",
  changes: [
    { after: "w015", to: "discussing" },
    { after: "w017", to: "waiting", room: true, why: "w017" },
  ],
};

export const DISCUSSING: ConversationSpec = {
  script: BACKEND,
  key: "sdk-release",
  titleSource: "machine",
  whereStands:
    "Retries on 429s made it into 0.9. Mira spotted an outdated README example before the tag.",
  until: "w062",
  changes: [
    { after: "w026", to: "discussing" },
    { after: "w029", to: "waiting", waitingOn: ["kai"], why: "w029" },
    { after: "w032", to: "discussing", why: "w032" },
  ],
};

export const SHORT: ConversationSpec = {
  ...DISCUSSING,
  until: "w027",
  changes: [{ after: "w026", to: "discussing" }],
};

export const DECIDED: ConversationSpec = {
  script: BACKEND,
  key: "webhook-timeouts",
  titleSource: "machine",
  whereStands:
    "Retry for 24 hours with backoff, then dead-letter with a replay button and an email to admins.",
  until: "w059",
  changes: [
    { after: "w045", to: "discussing" },
    { after: "w056", to: "agreed", cause: "model", why: "w056" },
    { after: "w058", to: "decided", by: "theo" },
  ],
  decision: {
    after: "w058",
    by: "theo",
    title: "Retry webhooks for 24 hours, then dead-letter them with a replay button",
    statement:
      "Failed webhook deliveries retry with exponential backoff for 24 hours, then move to a dead-letter queue that admins can replay from settings.",
    points: [
      "Kai owns the retry schedule.",
      "Juno builds the dead-letter table and the replay button.",
      "Admins get an email when a delivery lands in dead letter.",
    ],
  },
};

export const AGREED_AGAIN: ConversationSpec = {
  script: BACKEND,
  key: "webhook-timeouts",
  titleSource: "machine",
  whereStands: "Retry for 24 hours, dead-letter with a replay button, and now an email to admins.",
  until: "w059",
  changes: [
    { after: "w045", to: "discussing" },
    { after: "w056", to: "agreed", cause: "model", why: "w056" },
    { after: "w059", to: "agreed", cause: "model", why: "w059" },
  ],
  agreement: {
    after: "w059",
    statement:
      "Retry for 24 hours with backoff, then dead-letter with a replay button and email the admins.",
  },
};

export const DECIDED_LONG_AGO: ConversationSpec = {
  ...DECIDED,
  followUps: 130,
};

export const DECIDED_THEN_DOING: ConversationSpec = {
  ...DECIDED,
  changes: [...DECIDED.changes, { after: "w059", to: "doing", by: "theo" }],
};

export const LONG_HISTORY: ConversationSpec = {
  script: BACKEND,
  key: "deploy-queue",
  titleSource: "machine",
  whereStands: "The migration lock now expires after 30 minutes with a heartbeat, live in prod.",
  changes: [
    { after: "w003", to: "discussing" },
    { after: "w012", to: "waiting", waitingOn: ["kai"], why: "w012" },
    { after: "w014", to: "agreed", cause: "model", why: "w014" },
    { after: "w030", to: "doing", cause: "pull_request", why: "w030" },
    { after: "w036", to: "done", cause: "pull_request", why: "w036" },
    { after: "w069", to: "doing", by: "kai" },
    { after: "w076", to: "done", cause: "pull_request", why: "w076" },
  ],
  callTopic: { after: "w043", title: "Backend standup" },
};

export const STARTED_AS_POST: ConversationSpec = {
  script: BACKEND,
  key: "pg-pool",
  titleSource: "person",
  whereStands:
    "Digest pools are capped at 2 and the API at 40. Peak was 71 connections, no errors.",
  openingFrom: "w015",
  changes: [
    { after: "w015", to: "discussing" },
    { after: "w038", to: "doing", cause: "pull_request", statusId: "cs-in-review", why: "w038" },
  ],
  circleStatus: { id: "cs-in-review", label: "In review" },
  agentWorking: true,
};

export const PLATFORM_SPECS: ReadonlyArray<ConversationSpec> = [
  {
    script: PLATFORM,
    key: "webhook-secret",
    titleSource: "machine",
    whereStands:
      "Everyone agreed to rotate the secret into Infisical. Nobody has picked it up yet.",
    until: "k016",
    changes: [
      { after: "k004", to: "discussing" },
      { after: "k011", to: "agreed", why: "k011" },
    ],
  },
  {
    script: PLATFORM,
    key: "ci-cache",
    titleSource: "machine",
    whereStands: "PUBLIC_BUILD_SHA moved out of globalEnv. CI is back to 6 minutes.",
    changes: [
      { after: "k002", to: "discussing" },
      { after: "k025", to: "doing", why: "k025" },
      { after: "k036", to: "done", why: "k036" },
    ],
  },
  {
    script: PLATFORM,
    key: "oncall-rota",
    titleSource: "person",
    whereStands: "The holiday rota is final and in the doc.",
    changes: [
      { after: "k048", to: "discussing" },
      { after: "k076", to: "quiet" },
    ],
  },
  {
    script: PLATFORM,
    key: "status-page",
    titleSource: "machine",
    whereStands: "A synthetic check posts an incident after two failures in a row.",
    changes: [
      { after: "k082", to: "discussing" },
      { after: "k088", to: "doing", why: "k088" },
      { after: "k089", to: "done", why: "k089" },
    ],
  },
];

export const BACKEND_SPECS: ReadonlyArray<ConversationSpec> = [
  WAITING_ON_YOU,
  DISCUSSING,
  DECIDED,
  LONG_HISTORY,
  STARTED_AS_POST,
];
