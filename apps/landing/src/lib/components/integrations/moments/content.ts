import type { StoryPhase } from "$lib/story/types";
import { CONVERSATIONS, PEOPLE, PULL_REQUEST, RUN, SHEET } from "$lib/story/fixtures";

export interface MomentPhases {
  before: StoryPhase;
  after: StoryPhase;
}

export interface MomentChatLine {
  id: string;
  time: string;
  text: string;
}

export interface MemoryLine {
  id: string;
  note: string;
  fact: string;
  kind: string;
}

const PULL_REQUEST_EDITS = RUN.activities.flatMap((activity) => activity.diff ?? []);

export const MOMENT_CHROME = {
  justNow: "just now",
} as const;

export const GITHUB_MOMENT = {
  conversation: CONVERSATIONS.checklist.title,
  phases: { before: "doing", after: "done" } satisfies MomentPhases,
  message: {
    id: "github-pr-up",
    time: "10:50 AM",
    text: "Done. PR is up:",
  } satisfies MomentChatLine,
  pullRequest: {
    title: PULL_REQUEST.title,
    source: "GitHub",
    kind: "Pull request",
    branch: "main ← reintersect/three-step-checklist",
    added: PULL_REQUEST_EDITS.reduce((total, diff) => total + diff.added, 0),
    removed: PULL_REQUEST_EDITS.reduce((total, diff) => total + diff.removed, 0),
    files: `${PULL_REQUEST_EDITS.length} files`,
    stateBefore: "Draft",
    stateAfter: "Merged just now",
  },
} as const;

export const LINEAR_MOMENT = {
  conversation: CONVERSATIONS.welcomeEmail.title,
  phases: { before: "doing", after: "done" } satisfies MomentPhases,
  report: {
    id: "linear-twice",
    time: "9:12 AM",
    text: "welcome email went out twice again 😬",
  } satisfies MomentChatLine,
  reporter: PEOPLE.leo,
  filed: {
    id: "linear-filed",
    time: "9:13 AM",
    text: "Filed it for Sam:",
  } satisfies MomentChatLine,
  issue: {
    identifier: "FAT-118",
    team: "Engineering",
    title: CONVERSATIONS.welcomeEmail.title,
    updated: `Updated ${MOMENT_CHROME.justNow}`,
    statusBefore: { label: "In Progress", color: "#f2c94c" },
    statusAfter: { label: "Done", color: "#5e6ad2" },
    priority: "High",
    open: "Open in Linear",
  },
} as const;

export const GRANOLA_MOMENT = {
  answer: {
    heading: "Answer",
    count: "2 sources",
    text: "At the first board.",
  },
  note: {
    context: "Granola",
    date: "Oct 20",
    duration: "25m",
    title: "Activation sync",
    attendees: [PEOPLE.maya, PEOPLE.sam],
    open: "Open in Granola",
  },
  recorded: "Recorded Oct 20",
  lines: [
    {
      id: "first-board",
      note: "Activation = first board created",
      fact: "Activation is the first board",
      kind: "Knowledge",
    },
    {
      id: "funnel-step",
      note: "Sam: add a board step to w43",
      fact: "Sam adds a board step to w43",
      kind: "Commitment",
    },
  ] satisfies readonly MemoryLine[],
} as const;

export const MCP_MOMENT = {
  section: {
    title: "MCP servers",
    description:
      "Remote servers whose tools agents can use. Each person connects their own account.",
    add: "Add server",
  },
  server: {
    name: "Fathom Metrics",
    detail: "metrics.example.com · 4 of 4 tools on",
  },
  time: "2:41 PM",
  worked: "Worked for 14s.",
  search: {
    label: "Searched for a tool that can pull activation by onboarding step.",
    useCase: "Pull activation by onboarding step",
  },
  sheet: `Viewed the ${SHEET.sheets[0]} sheet of ${SHEET.fileName}.`,
  toolRunning: "Using activation by step in Fathom Metrics…",
  toolUsed: "Used activation by step in Fathom Metrics.",
  reply: "31% of new workspaces now make it past the board, up from 14% in w32.",
} as const;

export interface AppLogLine {
  id: string;
  time: string;
  text: string;
}

export const WEBHOOK_MOMENT = {
  toolbar: { filter: "All apps", search: "Search titles" },
  stream: "Deploys",
  topic: "Deploy 214",
  events: [
    { id: "started", time: "2:12 PM", text: "Deploy 214 started on main." },
    { id: "failed", time: "2:14 PM", text: "Deploy 214 failed. Migrations timed out." },
    { id: "retried", time: "2:15 PM", text: "Sam retried deploy 214." },
  ] satisfies readonly AppLogLine[],
  arriving: {
    id: "finished",
    time: "2:19 PM",
    text: "Deploy 214 finished. All checks passed.",
  } satisfies AppLogLine,
} as const;
