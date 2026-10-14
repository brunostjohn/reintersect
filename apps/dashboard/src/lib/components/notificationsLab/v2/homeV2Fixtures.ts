// i18n-ignore-file: storybook fixtures for the reading Home
import type {
  BriefSentence,
  RiverDigest,
} from "$lib/components/notificationsLab/labScenarioFixtures";
import type { LabAmbient, LabStack } from "$lib/components/notificationsLab/types";
import type { ActivityItem } from "./types";
import {
  AGREED,
  BRAND,
  FABIA,
  HIRING,
  PARTNERS,
  PRIYA,
  PRODUCT,
  REINTERSECT,
  SNOOZED,
} from "$lib/components/notificationsLab/labFixtures";
import { OPS } from "$lib/components/notificationsLab/labScenarioFixtures";
import { CLAUDE, CODEX } from "$lib/components/notificationsLab/sourceFixtures";
import { NEEDS_YOU, WORTH_KNOWING } from "./activityFixtures";
import {
  ADA,
  BACKEND,
  DEPLOY_QUEUE,
  JUNO,
  PG_POOL,
  RATE_LIMITS,
  SDK_RELEASE,
  THEO,
} from "./backendFixtures";
import { ANA, MAYA } from "./threadFixtures";

const stackOf = (id: string) =>
  [...NEEDS_YOU, ...WORTH_KNOWING].find((item) => item.stack.id === id)?.stack ?? RATE_LIMITS.stack;

const itemStack = (item: ActivityItem) => item.stack;

export const LAST_LOOKED = "14:05";

export const AWAY_SINCE = "Friday 18:12";

export const AGENT_NOUNS = "agents";

const SDK_LINE: BriefSentence = {
  id: "v2-since-sdk",
  section: "moved",
  text: "Juno answered Theo's question for you: retries on 429s ship in SDK 0.9, with backoff and jitter.",
  sure: true,
  circle: BACKEND,
  people: [JUNO, THEO],
  messages: 3,
  stack: itemStack(SDK_RELEASE),
};

export const SINCE_LINES: ReadonlyArray<BriefSentence> = [
  SDK_LINE,
  {
    id: "v2-since-deploy",
    section: "moved",
    text: "The migration lock now expires after 30 minutes, and the fix is live in prod. Deploys are moving again.",
    sure: true,
    circle: BACKEND,
    people: [JUNO, ADA],
    messages: 4,
    stack: itemStack(DEPLOY_QUEUE),
  },
  {
    id: "v2-since-shared",
    section: "moved",
    text: "Maya shared Churn analysis for September with you. Claude Code is still pulling from Stripe.",
    sure: true,
    circle: null,
    people: [MAYA, CLAUDE],
    messages: 1,
    stack: stackOf("src-agent-shared"),
  },
];

const CODEX_ANSWER: LabStack = {
  id: "v2-codex-answer",
  subject: { kind: "agentChat", agent: "codex", run: "finished", shared: false },
  tier: "worthKnowing",
  reason: { kind: "agentDone", agent: CODEX.name },
  circle: null,
  title: "Why deploys slowed down last week",
  titleByMachine: true,
  whereItStands: "The image cache was cold after the runner upgrade. No code changes.",
  lead: null,
  people: [CODEX],
  events: [
    {
      kind: "run",
      id: "v2-ca1",
      person: CODEX,
      text: "Compared 40 deploys before and after the runner upgrade on 2 October.",
      at: "Sat",
    },
    {
      kind: "run",
      id: "v2-ca2",
      person: CODEX,
      text: "The image cache was cold after the upgrade. It's warm again since Sunday.",
      at: "Sat",
    },
  ],
  newCount: 2,
  updatedAt: "Sat",
  primary: "openChat",
  state: "new",
};

const BRAND_AGREED: LabStack = {
  ...AGREED,
  id: "v2-brand-agreed",
  tier: "worthKnowing",
  reason: { kind: "followingCircle" },
  people: [MAYA, ANA],
};

const HIRING_LOOP: LabStack = {
  ...SNOOZED,
  id: "v2-hiring-loop",
  tier: "worthKnowing",
  reason: { kind: "followingCircle" },
  state: "new",
  events: [
    {
      kind: "message",
      id: "v2-hl1",
      person: PRIYA,
      text: "Should the portfolio review come before or after the culture chat?",
      at: "Sat",
    },
    {
      kind: "message",
      id: "v2-hl2",
      person: FABIA,
      text: "Before, so we can skip the rest if it's a no.",
      at: "Sat",
    },
  ],
};

export const AWAY_BRIEF: ReadonlyArray<BriefSentence> = [
  {
    id: "v2-away-changelog",
    section: "agents",
    text: "Reintersect drafted the October changelog from 9 merged pull requests, grouped into Calls, Imports and Agents.",
    sure: true,
    circle: null,
    people: [REINTERSECT],
    messages: 1,
    stack: stackOf("src-agent-done"),
  },
  {
    id: "v2-away-codex",
    section: "agents",
    text: "Codex found why deploys slowed down last week: the image cache was cold after the runner upgrade. It changed no code.",
    sure: true,
    circle: null,
    people: [CODEX],
    messages: 2,
    stack: CODEX_ANSWER,
  },
  {
    id: "v2-away-decided",
    section: "decided",
    text: "Maya made it a decision: the pricing page launches Thursday 16 October, and monthly stays at €12.",
    sure: true,
    circle: PRODUCT,
    people: [MAYA],
    messages: 11,
    stack: stackOf("src-decision"),
  },
  {
    id: "v2-away-agreed",
    section: "agreed",
    text: "Brand agreed on the medium wordmark weight with tighter tracking. Nobody has made it a decision yet.",
    sure: true,
    circle: BRAND,
    people: [MAYA, ANA],
    messages: 9,
    stack: BRAND_AGREED,
  },
  SDK_LINE,
  {
    id: "v2-away-pool",
    section: "moved",
    text: "Digest pools are capped at 2 and the API at 40. The 10am burst peaked at 71 connections with no errors.",
    sure: true,
    circle: BACKEND,
    people: [THEO, JUNO],
    messages: 14,
    stack: itemStack(PG_POOL),
  },
  {
    id: "v2-away-hiring",
    section: "moved",
    text: "Hiring talked about the order of the design lead interview loop.",
    sure: false,
    circle: HIRING,
    people: [PRIYA, FABIA],
    messages: 21,
    stack: HIRING_LOOP,
  },
];

export const RIVER_NOW_V2 = [itemStack(DEPLOY_QUEUE), itemStack(PG_POOL)];

export const RIVER_EARLIER_V2 = [
  itemStack(SDK_RELEASE),
  stackOf("src-agent-shared"),
  stackOf("src-agent-done"),
  stackOf("v2-recap"),
];

export const YESTERDAY_V2: ReadonlyArray<RiverDigest> = [
  { id: "v2-ry1", circle: BACKEND, moved: 4, decided: 1 },
  { id: "v2-ry2", circle: PRODUCT, moved: 3, decided: 1 },
];

export const WEEK_V2: ReadonlyArray<RiverDigest> = [
  { id: "v2-rw1", circle: BACKEND, moved: 9, decided: 2 },
  { id: "v2-rw2", circle: HIRING, moved: 2, decided: 0 },
  { id: "v2-rw3", circle: PARTNERS, moved: 1, decided: 0 },
];

export const AROUND_V2: ReadonlyArray<LabAmbient> = [
  { circle: BACKEND, messages: 31, conversations: 5 },
  { circle: PRODUCT, messages: 12, conversations: 3 },
  { circle: BRAND, messages: 6, conversations: 2 },
  { circle: HIRING, messages: 5, conversations: 1 },
  { circle: OPS, messages: 2, conversations: 1 },
];

export const RUNS_YESTERDAY = { runs: 5, changes: 2 };

export const RUNS_WEEK = { runs: 17, changes: 6 };

export const NEEDS_YOU_STACKS = NEEDS_YOU.map(itemStack);
