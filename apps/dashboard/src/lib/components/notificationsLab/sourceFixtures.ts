import type { LabApp, LabPerson, LabStack } from "./types";
import {
  AGREED,
  DIRECT,
  FABIA,
  IN_MOTION,
  KAI,
  MAYA,
  PARTNERS,
  PLATFORM,
  PRIYA,
  PRODUCT,
  REINTERSECT,
  THEO,
  WAITING,
} from "./labFixtures";

const agent = (id: string, name: string, kind: LabPerson["agent"]): LabPerson => ({
  id,
  name,
  kind: "agent",
  agent: kind,
});

export const CLAUDE = agent("lab-claude", "Claude Code", "claudeCode");
export const CODEX = agent("lab-codex", "Codex", "codex");

export const LINEAR: LabApp = { id: "app-linear", name: "Linear", stream: "Product issues" };
export const GITHUB: LabApp = { id: "app-github", name: "GitHub", stream: "Deploys" };
export const SENTRY: LabApp = { id: "app-sentry", name: "Sentry", stream: "Production errors" };

const base = {
  circle: null,
  titleByMachine: true,
  whereItStands: null,
  lead: null,
  newCount: 1,
  primary: null,
  state: "new",
} as const;

export const CALL_SOON_STACK: LabStack = {
  ...base,
  id: "src-call-soon",
  subject: { kind: "call", live: false },
  tier: "needsYou",
  reason: { kind: "callSoon", startsIn: "in 8 min" },
  circle: PRODUCT,
  title: "Pricing review",
  titleByMachine: false,
  whereItStands: "Agenda: the annual discount, the launch date and the changelog.",
  people: [KAI, MAYA, THEO],
  events: [
    { kind: "item", id: "cs1", text: "Kai scheduled it for 9:30 and invited 3 people.", at: "Mon" },
    { kind: "item", id: "cs2", text: "Moved to 10:00.", at: "8:02" },
  ],
  newCount: 1,
  updatedAt: "8:02",
  primary: "join",
};

export const AGENT_APPROVAL: LabStack = {
  ...base,
  id: "src-agent-approval",
  subject: { kind: "agentChat", agent: "claudeCode", run: "needsApproval", shared: false },
  tier: "needsYou",
  reason: { kind: "agentApproval", agent: "Claude Code" },
  title: "Migrate notification read keys",
  whereItStands: "The read keys are rewritten and 214 tests pass. It wants to push the branch.",
  people: [CLAUDE],
  events: [
    {
      kind: "run",
      id: "ap1",
      person: CLAUDE,
      text: "Rewrote read keys for 4 notification kinds.",
      at: "9:02",
    },
    {
      kind: "task",
      id: "ap2",
      task: "subagent",
      text: "Audit callers of readKeys: 11 call sites, all covered.",
      at: "9:10",
    },
    {
      kind: "task",
      id: "ap3",
      task: "background",
      text: "pnpm test passed, 214 tests.",
      at: "9:18",
    },
    {
      kind: "approval",
      id: "ap4",
      tool: "Bash",
      detail: "git push origin notif-read-keys",
      at: "9:31",
    },
  ],
  newCount: 3,
  updatedAt: "9:31",
  primary: "approve",
};

export const AGENT_CHANGES: LabStack = {
  ...base,
  id: "src-agent-changes",
  subject: { kind: "agentChat", agent: "claudeCode", run: "finished", shared: false },
  tier: "needsYou",
  reason: { kind: "agentChanges", agent: "Claude Code" },
  circle: null,
  title: "Chunked Slack imports",
  whereItStands: "Imports stream in 50 MB chunks. Peak memory fell from 1.9 GB to 380 MB.",
  people: [CLAUDE, THEO],
  events: [
    {
      kind: "run",
      id: "ch1",
      person: CLAUDE,
      text: "Split the importer into a chunked reader.",
      at: "7:40",
    },
    {
      kind: "task",
      id: "ch2",
      task: "subagent",
      text: "Check the memory ceiling: peak 380 MB on the Northwind export.",
      at: "7:58",
    },
    {
      kind: "changes",
      id: "ch3",
      files: 6,
      added: 214,
      removed: 38,
      pullRequest: "Draft PR #2081",
      at: "8:05",
    },
  ],
  newCount: 3,
  updatedAt: "8:05",
  primary: "review",
};

export const AGENT_FAILED: LabStack = {
  ...base,
  id: "src-agent-failed",
  subject: { kind: "agentChat", agent: "codex", run: "failed", shared: false },
  tier: "needsYou",
  reason: { kind: "agentFailed", agent: "Codex" },
  title: "Fix the flaky calls e2e",
  lead: "Stopped: the sandbox hit its 60 minute limit after reproducing the flake.",
  people: [CODEX],
  events: [
    {
      kind: "run",
      id: "fa1",
      person: CODEX,
      text: "Reproduced the flake 3 times in 20 runs.",
      at: "6:50",
    },
    {
      kind: "task",
      id: "fa2",
      task: "monitor",
      text: "Watching the e2e shard for a fourth failure.",
      at: "7:02",
    },
    {
      kind: "failure",
      id: "fa3",
      text: "Stopped: the sandbox hit its 60 minute limit.",
      at: "7:51",
    },
  ],
  newCount: 2,
  updatedAt: "7:51",
  primary: "retry",
};

export const INTEGRATION: LabStack = {
  ...base,
  id: "src-integration",
  subject: { kind: "integration", provider: "GitHub" },
  tier: "needsYou",
  reason: { kind: "integrationLost", provider: "GitHub" },
  title: "GitHub",
  titleByMachine: false,
  whereItStands: "Agents can't open pull requests and GitHub links stop updating.",
  people: [],
  events: [
    {
      kind: "item",
      id: "in1",
      text: "The GitHub app was uninstalled from reintersect-labs.",
      at: "7:12",
    },
  ],
  updatedAt: "7:12",
  primary: "reconnect",
};

export const PROMISE_MINE: LabStack = {
  ...base,
  id: "src-promise-mine",
  subject: { kind: "promise", mine: true, overdue: true },
  tier: "needsYou",
  reason: { kind: "promiseOverdue", due: "Friday" },
  circle: PARTNERS,
  title: "Send the partner brief to Fabia",
  titleByMachine: false,
  whereItStands: "Fabia is waiting on it to book the Northwind kickoff.",
  people: [FABIA],
  events: [
    { kind: "item", id: "pm1", text: "You said this on Partner sync with Northwind.", at: "Thu" },
    {
      kind: "message",
      id: "pm2",
      person: FABIA,
      text: "Once the brief is in I'll book the kickoff.",
      at: "Fri",
    },
  ],
  updatedAt: "Fri",
  primary: "markDone",
};

export const DECISION: LabStack = {
  ...base,
  id: "src-decision",
  subject: { kind: "decision" },
  tier: "worthKnowing",
  reason: { kind: "decided", person: KAI },
  circle: PRODUCT,
  title: "Launch the pricing page on Thursday 16 October",
  titleByMachine: false,
  whereItStands: "Monthly stays at €12. Annual gets 20% off for the launch.",
  people: [KAI, MAYA, THEO],
  events: [
    {
      kind: "message",
      id: "de1",
      person: KAI,
      text: "Thursday it is. Nobody wants a Friday launch.",
      at: "8:01",
    },
    {
      kind: "decision",
      id: "de2",
      title: "Launch the pricing page on Thursday 16 October",
      statement: "We launch Thursday. Monthly stays at €12 and annual gets the launch discount.",
      at: "8:05",
    },
  ],
  updatedAt: "8:05",
  primary: "readDecision",
};

export const CALL_RECAP: LabStack = {
  ...base,
  id: "src-call-recap",
  subject: { kind: "call", live: false },
  tier: "worthKnowing",
  reason: { kind: "callSummary" },
  circle: PARTNERS,
  title: "Partner sync with Northwind",
  titleByMachine: false,
  whereItStands: "Northwind pilots in November with two teams. You own the partner brief.",
  people: [FABIA, KAI],
  events: [
    { kind: "item", id: "cr1", text: "Live for 32 minutes with 4 people.", at: "Thu" },
    {
      kind: "call",
      id: "cr2",
      title: "Recap",
      text: "4 topics, 2 action items, 1 agreement.",
      at: "7:40",
    },
  ],
  updatedAt: "7:40",
  primary: "readRecap",
};

export const AGENT_DONE: LabStack = {
  ...base,
  id: "src-agent-done",
  subject: { kind: "agentChat", agent: "reintersect", run: "finished", shared: false },
  tier: "worthKnowing",
  reason: { kind: "agentDone", agent: "Reintersect" },
  circle: PRODUCT,
  title: "October changelog draft",
  whereItStands: "9 entries from merged pull requests, grouped by area.",
  people: [REINTERSECT],
  events: [
    {
      kind: "run",
      id: "ad1",
      person: REINTERSECT,
      text: "Drafted 9 entries from merged pull requests.",
      at: "8:15",
    },
  ],
  updatedAt: "8:15",
  primary: "openChat",
};

export const AGENT_SHARED: LabStack = {
  ...base,
  id: "src-agent-shared",
  subject: { kind: "agentChat", agent: "claudeCode", run: "running", shared: true },
  tier: "worthKnowing",
  reason: { kind: "agentShared", person: MAYA },
  title: "Churn analysis for September",
  whereItStands: "Pulling cancellations and downgrades from Stripe.",
  people: [MAYA, CLAUDE],
  events: [
    {
      kind: "message",
      id: "sh1",
      person: MAYA,
      text: "Sam, adding you so you can check the plan mapping.",
      at: "8:30",
    },
  ],
  updatedAt: "8:30",
  primary: "openChat",
};

const QUESTION = "@Sam which plans count as churned: only cancellations, or downgrades too?";

export const AGENT_SHARED_ASKS: LabStack = {
  ...AGENT_SHARED,
  subject: { kind: "agentChat", agent: "claudeCode", run: "question", shared: true },
  tier: "needsYou",
  reason: { kind: "agentQuestion", agent: "Claude Code" },
  lead: QUESTION,
  newCount: 2,
  updatedAt: "9:44",
  primary: "answer",
  events: [
    ...AGENT_SHARED.events,
    { kind: "run", id: "sh2", person: CLAUDE, text: QUESTION, at: "9:44" },
  ],
};

export const APP_ASSIGNED: LabStack = {
  ...base,
  id: "src-app",
  subject: { kind: "app", app: LINEAR },
  tier: "worthKnowing",
  reason: { kind: "appAssigned", count: 2 },
  circle: PRODUCT,
  title: "Linear · Product issues",
  titleByMachine: false,
  whereItStands: "Two issues assigned to you moved to In review.",
  people: [PRIYA],
  events: [
    {
      kind: "item",
      id: "li1",
      text: "REI-412 Retry limit for big imports moved to In review.",
      at: "8:40",
    },
    {
      kind: "item",
      id: "li2",
      text: "REI-418 Wordmark export sizes moved to In review.",
      at: "8:52",
    },
  ],
  newCount: 2,
  updatedAt: "8:52",
  primary: "openApp",
};

export const PROMISE_THEIRS: LabStack = {
  ...base,
  id: "src-promise-theirs",
  subject: { kind: "promise", mine: false, overdue: true },
  tier: "worthKnowing",
  reason: { kind: "promiseTheirs", person: THEO, due: "Wednesday" },
  circle: PLATFORM,
  title: "Export fix for the wordmark tool",
  titleByMachine: false,
  people: [THEO],
  events: [
    {
      kind: "message",
      id: "pt1",
      person: THEO,
      text: "I'll have the export fix in by Wednesday.",
      at: "Mon",
    },
  ],
  updatedAt: "Wed",
  primary: "nudge",
};

export const SOURCE_STACKS: ReadonlyArray<LabStack> = [
  CALL_SOON_STACK,
  AGENT_APPROVAL,
  WAITING,
  DIRECT,
  AGENT_CHANGES,
  AGENT_FAILED,
  AGREED,
  PROMISE_MINE,
  INTEGRATION,
  DECISION,
  AGENT_SHARED,
  CALL_RECAP,
  AGENT_DONE,
  IN_MOTION,
  APP_ASSIGNED,
  PROMISE_THEIRS,
];

export const withQuestion = (stacks: ReadonlyArray<LabStack>) => [
  AGENT_SHARED_ASKS,
  ...stacks.filter((stack) => stack.id !== AGENT_SHARED.id),
];

export interface AppAmbient {
  readonly app: LabApp;
  readonly count: number;
}

export const APP_AMBIENT: ReadonlyArray<AppAmbient> = [
  { app: GITHUB, count: 14 },
  { app: SENTRY, count: 6 },
];

export const AGENT_RUNS_YESTERDAY = { runs: 5, changes: 2 };

export const AGENT_RUNS_WEEK = { runs: 17, changes: 6 };
