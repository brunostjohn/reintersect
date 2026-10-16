import type { Prisma } from "@reintersect/database/generatedClient";
import { AUSTIN_MEMBER_ID, FABIA_MEMBER_ID } from "./ids";

type JsonNode = Prisma.InputJsonObject;

export const blocksPlaygroundId = (kind: string, key = "") =>
  `blocksplay${kind}${key}`.padEnd(24, "0");

export const BLOCKS_PLAYGROUND_TEAM_ID = blocksPlaygroundId("circle");
export const BLOCKS_PLAYGROUND_SLUG = "blocks-playground";
export const BLOCKS_PLAYGROUND_APP_ID = blocksPlaygroundId("app");
export const BLOCKS_PLAYGROUND_VERSION_ID = blocksPlaygroundId("version");
export const BLOCKS_PLAYGROUND_INSTALL_ID = blocksPlaygroundId("install");
export const BLOCKS_PLAYGROUND_APP_NAME = "Acme Ops";

const DAY_MS = 86_400_000;
const PR_URL = "https://github.com/acme/app/pull/1944";

const node = (type: string, attrs?: JsonNode, content?: ReadonlyArray<JsonNode>): JsonNode => ({
  type,
  ...(attrs === undefined ? {} : { attrs }),
  ...(content === undefined ? {} : { content }),
});

const text = (value: string, marks?: ReadonlyArray<JsonNode>): JsonNode => ({
  type: "text",
  text: value,
  ...(marks === undefined ? {} : { marks }),
});

const line = (value: string) => node("uiText", undefined, [text(value)]);

const actionButton = (label: string, ref: string, attrs: JsonNode = {}) =>
  node("uiButton", { buttonType: "action", label, action: { ref }, ...attrs });

const choice = (value: string, label: string) => node("uiChoice", { value, label });

const audienceSlot = (index: number) => node("uiAudienceSlot", { slot: `slot_${index}` });

export const blockDocument = (summary: string, content: ReadonlyArray<JsonNode>): JsonNode => ({
  type: "uiBlock",
  attrs: { catalog: 1, summary },
  content,
});

interface BlockVote {
  readonly input: string;
  readonly memberId: string;
  readonly value: string;
}

interface BlockFixture {
  readonly key: string;
  readonly blockType: string;
  readonly postTitle: string;
  readonly instructions: string;
  readonly title: string;
  readonly summary: string;
  readonly final: boolean;
  readonly tree: JsonNode;
  readonly creatorSlots: ReadonlyArray<ReadonlyArray<JsonNode>>;
  readonly actions: { readonly [ref: string]: string };
  readonly votes: ReadonlyArray<BlockVote>;
}

const POLL_SUMMARY = "Poll: where should the offsite be? 2 people responded";
const APPROVAL_SUMMARY = "Production deploy of api v2.4.0 awaiting approval";
const PR_SUMMARY = "Pull request #1944: review tab with line comments, open, 2 checks failing";
const VOTE_SUMMARY = "Go or no go on api v2.4.0: closed with 2 go votes";

const pollTree = (now: number) =>
  blockDocument(POLL_SUMMARY, [
    node("uiHeader", undefined, [
      node("uiHeaderLeading", undefined, [node("uiIcon", { name: "chart-bar" })]),
      node("uiHeaderTitle", undefined, [text("Where should the offsite be?")]),
    ]),
    node(
      "uiChoiceGroup",
      {
        input: "i:venue",
        label: "Venue",
        appearance: "list",
        scope: "viewer",
        results: "host",
        anonymous: false,
        clearable: true,
      },
      [choice("lisbon", "Lisbon"), choice("dublin", "Dublin"), choice("berlin", "Berlin")],
    ),
    node("uiActions", undefined, [audienceSlot(0)]),
    node("uiFooter", undefined, [
      node("uiText", { muted: true }, [
        text("Closes "),
        node("uiTime", {
          datetime: new Date(now + 2 * DAY_MS).toISOString(),
          format: "relative",
        }),
      ]),
    ]),
  ]);

const APPROVAL_TREE = blockDocument(APPROVAL_SUMMARY, [
  node("uiHeader", undefined, [
    node("uiHeaderTitle", undefined, [text("Deploy api v2.4.0 to production")]),
    node("uiHeaderTrailing", undefined, [
      node("uiBadge", { label: "Awaiting approval", tone: "warning" }),
    ]),
  ]),
  node("uiMetrics", undefined, [
    node("uiMetric", {
      label: "Error rate",
      value: 0.002,
      format: "percent",
      delta: { value: -0.001, goodWhen: "down" },
    }),
    node("uiMetric", {
      label: "p95 latency",
      value: 180,
      format: "duration",
      trend: [210, 195, 180],
    }),
  ]),
  node("uiProgress", { label: "Canary traffic", value: 25 }),
  node("uiCallout", { tone: "warning", title: "Change freeze starts Friday" }, [
    line("Approve before Thursday 18:00."),
  ]),
  node("uiSection", { handle: "s:reject", title: "Reject with a reason", collapsed: true }, [
    node("uiForm", { action: { ref: "a1" } }, [
      node("uiTextInput", { input: "reason", label: "Reason", multiline: true, required: true }),
      node("uiActions", undefined, [
        node("uiButton", { buttonType: "submit", label: "Reject deploy" }),
      ]),
    ]),
  ]),
  node("uiActions", undefined, [
    actionButton("Approve", "a0"),
    node("uiButton", { buttonType: "toggle", label: "Reject", section: "s:reject" }),
    node("uiButton", { buttonType: "copy", label: "Copy version", copy: "v2.4.0" }),
  ]),
]);

const PR_TREE = blockDocument(PR_SUMMARY, [
  node("uiHeader", { href: PR_URL }, [
    node("uiHeaderLeading", undefined, [
      node("uiIcon", { name: "git-pull-request", label: "Pull request" }),
    ]),
    node("uiHeaderTitle", undefined, [text("Review tab with line comments #1944")]),
    node("uiHeaderTrailing", undefined, [node("uiStatus", { state: "running", label: "Open" })]),
  ]),
  node("uiMetaList", undefined, [
    node("uiMetaItem", undefined, [
      node("uiPerson", { name: "Bruno", href: "https://github.com/bruno" }),
    ]),
    node("uiMetaItem", { icon: "git-branch" }, [
      text("feat/review-tab", [{ type: "code" }]),
      text(" into "),
      text("dev", [{ type: "code" }]),
    ]),
    node("uiMetaItem", undefined, [text("+1,204 −310")]),
  ]),
  audienceSlot(0),
  node("uiFacts", undefined, [
    node("uiFact", { label: "Reviewers" }, [
      node("uiPerson", { name: "Ada" }),
      text(", "),
      node("uiPerson", { name: "Grace" }),
    ]),
    node("uiFact", { label: "Labels" }, [
      node("uiBadge", { label: "agents", swatch: "#0e8a16" }),
      text(" "),
      node("uiBadge", { label: "ui", swatch: "#1d76db" }),
    ]),
  ]),
  node("uiTabs", undefined, [
    node("uiTab", { label: "Checks", count: 3 }, [
      node("uiSteps", undefined, [
        node("uiStep", { label: "Typecheck", state: "success" }),
        node("uiStep", { label: "Unit tests", state: "failure", description: "2 failed" }),
        node("uiStep", { label: "E2E", state: "skipped" }),
      ]),
    ]),
    node("uiTab", { label: "Files" }, [
      node("uiTable", {
        label: "Changed files",
        columns: [
          { key: "path", label: "Path", kind: "text" },
          { key: "added", label: "Added", kind: "number" },
          { key: "removed", label: "Removed", kind: "number" },
        ],
        rows: [
          {
            key: "1",
            cells: { path: "apps/dashboard/src/review.svelte", added: 420, removed: 12 },
          },
          {
            key: "2",
            cells: { path: "packages/zero/src/queries/review.ts", added: 88, removed: 0 },
          },
        ],
      }),
    ]),
  ]),
  node("uiActions", undefined, [
    actionButton("Approve", "a0", { icon: "check" }),
    node("uiButton", { buttonType: "link", label: "Open on GitHub", href: PR_URL }),
    node("uiMenu", { label: "More" }, [
      node("uiMenuItem", {
        itemType: "action",
        label: "Close pull request",
        action: { ref: "a1" },
        confirm: { title: "Close #1944?" },
      }),
      node("uiMenuItem", { itemType: "copy", label: "Copy branch", copy: "feat/review-tab" }),
    ]),
  ]),
]);

const VOTE_TREE = blockDocument(VOTE_SUMMARY, [
  node("uiHeader", undefined, [
    node("uiHeaderTitle", undefined, [text("Ship api v2.4.0?")]),
    node("uiHeaderTrailing", undefined, [node("uiBadge", { label: "Go", tone: "success" })]),
  ]),
  node(
    "uiChoiceGroup",
    {
      input: "i:vote",
      label: "Vote",
      appearance: "segmented",
      scope: "viewer",
      results: "host",
    },
    [choice("go", "Go"), choice("no", "No go")],
  ),
]);

export const blockFixtures = (now: number): ReadonlyArray<BlockFixture> => [
  {
    key: "01",
    blockType: "poll",
    postTitle: "01 · Vote in an app poll",
    instructions: "Pick a venue, watch the respondents count move, then clear your vote.",
    title: "Where should the offsite be?",
    summary: POLL_SUMMARY,
    final: false,
    tree: pollTree(now),
    creatorSlots: [[actionButton("Close poll", "a0")]],
    actions: { a0: "close" },
    votes: [
      { input: "i:venue", memberId: AUSTIN_MEMBER_ID, value: "lisbon" },
      { input: "i:venue", memberId: FABIA_MEMBER_ID, value: "dublin" },
    ],
  },
  {
    key: "02",
    blockType: "deploy-approval",
    postTitle: "02 · Approve a deploy",
    instructions:
      "Approve goes to the app, which has no endpoint locally, so the block says the app isn't responding. Copy the version, or open the reject form.",
    title: "Deploy api v2.4.0 to production",
    summary: APPROVAL_SUMMARY,
    final: false,
    tree: APPROVAL_TREE,
    creatorSlots: [],
    actions: { a0: "approve", a1: "reject" },
    votes: [],
  },
  {
    key: "03",
    blockType: "pull-request",
    postTitle: "03 · Review a pull request",
    instructions: "Tabs, a table, a header link, creator-only notes and a menu with a copy item.",
    title: "Review tab with line comments #1944",
    summary: PR_SUMMARY,
    final: false,
    tree: PR_TREE,
    creatorSlots: [[line("Draft notes only you can see")]],
    actions: { a0: "approve", a1: "close" },
    votes: [],
  },
  {
    key: "04",
    blockType: "go-no-go",
    postTitle: "04 · Reopen a closed vote",
    instructions: "This vote closed with two go votes. You added it, so you can reopen it.",
    title: "Ship api v2.4.0?",
    summary: VOTE_SUMMARY,
    final: true,
    tree: VOTE_TREE,
    creatorSlots: [],
    actions: {},
    votes: [
      { input: "i:vote", memberId: FABIA_MEMBER_ID, value: "go" },
      { input: "i:vote", memberId: AUSTIN_MEMBER_ID, value: "go" },
    ],
  },
];

const ACTION_HINTS = { readOnly: false, destructive: false, idempotent: false };

const manifestBlock = (type: string, title: string, actions: ReadonlyArray<string>) => ({
  type,
  title,
  insertable: false,
  reopenable: true,
  props: { type: "object" },
  state: { type: "object" },
  inputs: {},
  sections: [],
  actions: actions.map((name) => ({ name, hints: ACTION_HINTS, scopes: [], agent: false })),
});

export const BLOCKS_PLAYGROUND_MANIFEST = {
  schemaVersion: 1,
  name: BLOCKS_PLAYGROUND_APP_NAME,
  slug: BLOCKS_PLAYGROUND_SLUG,
  hosting: "self",
  scopes: ["blocks:write"],
  egressHosts: [],
  domains: [],
  env: [],
  blocks: [
    manifestBlock("poll", "Poll", ["close"]),
    manifestBlock("deploy-approval", "Deploy approval", ["approve", "reject"]),
    manifestBlock("pull-request", "Pull request", ["approve", "close"]),
    manifestBlock("go-no-go", "Go or no go", []),
  ],
  references: [],
  messageActions: [],
  events: [],
};
