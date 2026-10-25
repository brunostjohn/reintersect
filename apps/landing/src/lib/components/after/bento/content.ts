import type { ConversationId, PeerLogoId, PersonId, SheetRow, StoryPhase } from "$lib/story/types";
import {
  CALL,
  CONVERSATIONS,
  circleById,
  DECISION,
  PEOPLE,
  PULL_REQUEST,
  SHEET,
} from "$lib/story/fixtures";

export interface FragmentPerson {
  id: string;
  name: string;
}

export interface FragmentMessage {
  id: string;
  time: string;
  text: string;
  conversation: ConversationId;
  phase: StoryPhase;
}

export type MemoryKind = "decision" | "knowledge" | "work_state";

export interface CodePart {
  kind: "plain" | "tag" | "string";
  text: string;
}

export interface MemoryFact {
  id: string;
  kind: MemoryKind;
  text: string;
  recorded: string;
}

export interface FragmentPromise {
  id: string;
  owner: PersonId;
  mine: boolean;
  text: string;
  due: string;
}

const sheetRowText = ({ step, started, finished, rate }: SheetRow) =>
  [step, started, finished, rate].join(",");

export const TYPING_LABEL = "Leo Park is typing…";

export const IMPORT_CHANNELS = ["#product", "#general", "#design"] as const;

export const IMPORT_REMEMBERING = {
  title: "Remembering what was said",
  progress: "Read 312 of 486 conversations so far…",
  done: 312,
  planned: 486,
} as const;

export const CONNECT = {
  peer: { id: "kestrel-studio", name: "Kestrel Studio" } satisfies FragmentPerson,
  peerLogo: "kestrel" satisfies PeerLogoId,
  circleName: "Agency pilot",
  connected: "Connected",
  guest: { id: "nina-okafor", name: "Nina Okafor" } satisfies FragmentPerson,
  question: {
    id: "c-kickoff",
    time: "11:02 AM",
    text: "hey! is the client report template still coming first? our q4 kickoff is on the 14th",
    conversation: "agencyTemplates",
    phase: "decided",
  } satisfies FragmentMessage,
  answer: {
    id: "c-ships-first",
    time: "11:05 AM",
    text: "yep, client report's first. content calendar + roadmap right after",
    conversation: "agencyTemplates",
    phase: "decided",
  } satisfies FragmentMessage,
  answeredBy: "leo" satisfies PersonId,
} as const;

export const MEMORY_KIND_WORDS: Record<MemoryKind, string> = {
  decision: "settled",
  knowledge: "know-how",
  work_state: "in progress",
};

export const REPOSITORY_MEMORY = {
  fromMemory: "From memory",
  repository: PULL_REQUEST.repository,
  narrative:
    "The Fathom web app. Onboarding lives in onboarding/checklist.ts, and its tests snapshot the checklist fixture.",
  facts: [
    {
      id: "fixture",
      kind: "knowledge",
      text: "Update the checklist fixture, not checklist.test.ts",
      recorded: "15m ago",
    },
    {
      id: "three-steps",
      kind: "decision",
      text: "Onboarding is three steps: connect, board, invite",
      recorded: "3w ago",
    },
  ] satisfies readonly MemoryFact[],
  lastChangeLabel: "Last change:",
  lastChange: PULL_REQUEST.title,
} as const;

export const SEARCH = {
  query: "onboarding",
  categories: [
    "All",
    "Conversations",
    "People",
    "Circles",
    "Decisions",
    "Files",
    "Calls",
    "Links",
    "Agents",
  ],
  decision: {
    title: DECISION.title,
    context: `Decision in ${circleById(CONVERSATIONS.checklist.circle).name}`,
  },
  file: {
    title: SHEET.fileName,
    extension: SHEET.extension,
    part: `Sheet ${SHEET.sheets[0]}`,
    excerpt: [SHEET.header.join(","), ...SHEET.rows.slice(0, 2).map(sheetRowText)].join(" "),
    circle: circleById(CONVERSATIONS.dropOff.circle).name,
  },
  call: {
    title: CALL.title,
    context: `Call in ${circleById(CALL.circle).name}`,
  },
} as const;

export const DM_CONTEXT = {
  title: `You and ${PEOPLE.leo.firstName}`,
  promisesLabel: "Promises",
  waitingLabel: "Conversations waiting",
  promises: [
    {
      id: "p-wording",
      owner: "maya",
      mine: true,
      text: "Send the final annual plan wording",
      due: "Due tomorrow",
    },
    {
      id: "p-tip",
      owner: "leo",
      mine: false,
      text: "Write the tour tip for the board",
      due: "Due Friday",
    },
  ] satisfies readonly FragmentPromise[],
  waiting: [
    {
      id: "w-pricing",
      title: CONVERSATIONS.pricingFaq.title,
      side: "Waiting on you",
      circle: circleById(CONVERSATIONS.pricingFaq.circle),
      age: "1h ago",
    },
  ],
} as const;

export const SDK_BLOCK = {
  title: "Onboarding checklist v2",
  status: "Shipped",
  factLabel: "Steps",
  factValue: "Connect, board, invite",
  action: "Open the pull request",
  attribution: "via Releases",
} as const;

export const SDK_CODE: readonly { id: string; indent: number; parts: readonly CodePart[] }[] = [
  {
    id: "import",
    indent: 0,
    parts: [
      {
        kind: "plain",
        text: "import { Actions, Block, Button, Fact, Facts, Header, Status } from ",
      },
      { kind: "string", text: '"@reintersect/sdk/components"' },
      { kind: "plain", text: ";" },
    ],
  },
  { id: "gap", indent: 0, parts: [] },
  {
    id: "block",
    indent: 0,
    parts: [
      { kind: "tag", text: "<Block" },
      { kind: "plain", text: " summary=" },
      { kind: "string", text: `"${SDK_BLOCK.title}: ${SDK_BLOCK.status}"` },
      { kind: "tag", text: ">" },
    ],
  },
  {
    id: "header",
    indent: 1,
    parts: [
      { kind: "tag", text: "<Header" },
      { kind: "plain", text: " trailing={" },
      { kind: "tag", text: "<Status" },
      { kind: "plain", text: " state=" },
      { kind: "string", text: '"done"' },
      { kind: "plain", text: " label=" },
      { kind: "string", text: `"${SDK_BLOCK.status}"` },
      { kind: "tag", text: " />" },
      { kind: "plain", text: "}" },
      { kind: "tag", text: ">" },
    ],
  },
  { id: "title", indent: 2, parts: [{ kind: "plain", text: SDK_BLOCK.title }] },
  { id: "header-close", indent: 1, parts: [{ kind: "tag", text: "</Header>" }] },
  { id: "facts", indent: 1, parts: [{ kind: "tag", text: "<Facts>" }] },
  {
    id: "fact",
    indent: 2,
    parts: [
      { kind: "tag", text: "<Fact" },
      { kind: "plain", text: " label=" },
      { kind: "string", text: `"${SDK_BLOCK.factLabel}"` },
      { kind: "tag", text: ">" },
      { kind: "plain", text: SDK_BLOCK.factValue },
      { kind: "tag", text: "</Fact>" },
    ],
  },
  { id: "facts-close", indent: 1, parts: [{ kind: "tag", text: "</Facts>" }] },
  { id: "actions", indent: 1, parts: [{ kind: "tag", text: "<Actions>" }] },
  {
    id: "button",
    indent: 2,
    parts: [
      { kind: "tag", text: "<Button" },
      { kind: "plain", text: " type=" },
      { kind: "string", text: '"link"' },
      { kind: "plain", text: " label=" },
      { kind: "string", text: `"${SDK_BLOCK.action}"` },
      { kind: "plain", text: " href={pullRequest.url}" },
      { kind: "tag", text: " />" },
    ],
  },
  { id: "actions-close", indent: 1, parts: [{ kind: "tag", text: "</Actions>" }] },
  { id: "block-close", indent: 0, parts: [{ kind: "tag", text: "</Block>" }] },
];
