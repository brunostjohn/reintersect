import type {
  ViewAuthor,
  ViewQuoteResource,
  ViewReply,
  ViewReplyRow,
  ViewResources,
} from "@reintersect/connect-svelte/types";
import type {
  PublicChatPartSchema,
  PublicChatTurnSchema,
  PublicLinkEncoded,
} from "@reintersect/effect/types/publicLink";
import {
  AARON,
  AARON_REPLY,
  CONVERSATION,
  CONVERSATION_REPLIES,
  DECISION,
  LONG_CONVERSATION,
  LONG_REPLIES,
  MARA,
  MARA_REPLY,
  QUIET_CONVERSATION,
} from "@reintersect/connect-svelte/fixtures";
import { scrubPassport } from "@reintersect/effect/publicLinks";
import { connectViewMentionKey, connectViewQuoteKey } from "@reintersect/effect/schema/connectView";
import { makePassportFixture, PASSPORT_FIXTURES } from "@reintersect/passport-svelte/fixtures";
import { Array } from "effect";

type ChatTurnWire = typeof PublicChatTurnSchema.Encoded;

type ChatPartWire = typeof PublicChatPartSchema.Encoded;

const SNAPSHOT_AT = "2026-10-07T09:00:00.000Z";

const CHAT_STARTED_AT = Date.parse("2026-10-06T14:00:00.000Z");

const TURN_GAP_MS = 120_000;

const NO_RESOURCES = QUIET_CONVERSATION.resources;

const DEV: ViewAuthor = { ...MARA, id: "actor_dev", name: "Dev Patel" };

const LENA: ViewAuthor = { ...MARA, id: "actor_lena", name: "Lena Ortiz" };

const SAM: ViewAuthor = { ...AARON, id: "actor_sam", name: "Sam Reyes" };

const text = (value: string) => ({ type: "text", text: value });

const paragraph = (...content: ReadonlyArray<Record<string, unknown>>) => ({
  type: "paragraph",
  content,
});

const doc = (...content: ReadonlyArray<Record<string, unknown>>) => ({ type: "doc", content });

const prose = (...texts: ReadonlyArray<string>) =>
  doc(...Array.map(texts, (value) => paragraph(text(value))));

const linkBase = (title: string) => ({
  link: { title, snapshotAt: SNAPSHOT_AT, includeReplies: true },
  workspace: { name: "Acme", logoUrl: null, seed: "org_acme" },
  circle: { name: "Rocicorp", emoji: "🤝" },
  sharer: MARA,
});

const replyPage = (items: ReadonlyArray<ViewReplyRow>) => ({
  items,
  previousCursor: null,
  nextCursor: null,
  anchorId: null,
  resources: NO_RESOURCES,
});

const isPublicRow = (row: ViewReplyRow) =>
  row.kind === "reply"
    ? row.author.kind !== "app"
    : row.eventKind === "postResolved" || row.eventKind === "postDecisionUpdated";

const LONG_POST_ROWS = Array.filter(LONG_REPLIES, isPublicRow);

const LONG_POST_TITLE =
  "zero-cache stalls after a TTL eviction under load, and what we need from the 0.25.1 replicator before the Thursday upgrade window";

const LONG_POST_PARAGRAPHS = [
  "Since Tuesday the cache stops answering after the TTL sweep runs under load.",
  "The sweep holds the replication lock for up to forty seconds while it walks every expired key, and writes queue behind it.",
  "Restarting the cache clears it, but the stall comes back the next night at the same point in the sweep.",
  "Pinning the TTL to thirty minutes stopped it for now, at the cost of a much bigger cache on every replica.",
  "We'd like Rocicorp's fix behind a flag so we can soak it on staging before it reaches production.",
];

const cited = (value: string, reply: ViewReply) => ({
  ...text(value),
  marks: [
    { type: "provenance", attrs: { sources: [{ kind: "reply", ref: reply.id, quote: value }] } },
  ],
});

const listItem = (value: string) => ({ type: "listItem", content: [paragraph(text(value))] });

const code = (value: string) => ({ ...text(value), marks: [{ type: "code" }] });

type TableCellContent = string | ReadonlyArray<Record<string, unknown>>;

const tableCell = (type: "tableHeader" | "tableCell", value: TableCellContent) => ({
  type,
  content: [typeof value === "string" ? paragraph(text(value)) : paragraph(...value)],
});

const tableRow = (type: "tableHeader" | "tableCell", cells: ReadonlyArray<TableCellContent>) => ({
  type: "tableRow",
  content: Array.map(cells, (value) => tableCell(type, value)),
});

const table = (
  header: ReadonlyArray<string>,
  rows: ReadonlyArray<ReadonlyArray<TableCellContent>>,
) => ({
  type: "table",
  content: [
    tableRow("tableHeader", header),
    ...Array.map(rows, (row) => tableRow("tableCell", row)),
  ],
});

const TABLES_POST_TITLE = "Where each replica stands before the 0.25.1 upgrade window";

const TABLES_POST_CONTENT = doc(
  paragraph(text("Quick status before Thursday. The headline numbers first:")),
  table(
    ["Metric", "Value"],
    [
      [
        "Replica lag at peak",
        "Dropped from 40 seconds to under a second once the sweep batched its deletes.",
      ],
      ["Cache size per replica", "Up 3x while the TTL stays pinned to thirty minutes."],
    ],
  ),
  paragraph(text("Where each region is:")),
  table(
    ["Region", "Status", "What changed"],
    [
      [
        "eu-west",
        "Recovered",
        "The flag has been on for two nights with no stall during the sweep.",
      ],
      ["us-east", "Watching", "The retry ran clean, but cold starts still log one slow query."],
      ["ap-south", "Pending", "Waiting for the next maintenance window."],
    ],
  ),
  paragraph(text("And the full rollout checklist:")),
  table(
    ["Step", "Owner", "Status", "Where", "Notes"],
    [
      [
        "Turn the flag on for staging",
        "Mara",
        "Done",
        [code("deploy/staging/zero.env")],
        "Soaked for 48 hours.",
      ],
      [
        "Update the rollback runbook",
        "Aaron",
        "In review",
        [code("docs/runbooks/replicator-rollback.md")],
        "Needs a second read before Thursday.",
      ],
      [
        "Unpin the TTL",
        "Dev",
        "Blocked",
        [code("packages/zero-cache/src/services/ttl.ts")],
        "Only after 0.25.1 is on every replica.",
      ],
    ],
  ),
);

const contextDetails = (...content: ReadonlyArray<Record<string, unknown>>) => ({
  type: "details",
  content: [
    { type: "detailsSummary", content: [text("Context")] },
    { type: "detailsContent", content },
  ],
});

const quote = (reply: ViewReply) =>
  ({
    visible: true,
    authorName: reply.author.name,
    authorAvatarUrl: reply.author.avatarUrl,
    viewerPath: "",
    sourceKind: "reply",
    content: reply.content,
    createdAt: reply.createdAt,
    editedAt: reply.editedAt,
  }) satisfies ViewQuoteResource;

const DECISION_QUOTES = {
  [connectViewQuoteKey({ kind: "reply", id: MARA_REPLY.id })]: quote(MARA_REPLY),
  [connectViewQuoteKey({ kind: "reply", id: AARON_REPLY.id })]: quote(AARON_REPLY),
};

const DECISION_DOCUMENT = doc(
  paragraph(text("Rocicorp ships the eviction fix in 0.25.1 behind a flag.")),
  {
    type: "bulletList",
    content: [
      listItem("Aaron ships 0.25.1 with the flag off by default."),
      listItem("Mara turns the flag on in staging and reports back after one full sweep."),
    ],
  },
  contextDetails(
    paragraph(
      text("The stall shows up on both sides: "),
      cited("We see the same stall on our replica when the sweep overlaps.", MARA_REPLY),
    ),
    paragraph(
      text("Rocicorp offered the flag: "),
      cited("We'll ship the fix behind a flag in 0.25.1.", AARON_REPLY),
    ),
  ),
);

const LONG_DECISION_TITLE =
  "Ship the eviction fix in 0.25.1 behind a flag, soak it on staging for a full week, then promote it region by region once the replicator holds under the Thursday load test";

const LONG_DECISION_DOCUMENT = doc(
  paragraph(
    text(
      "Rocicorp ships the eviction fix in 0.25.1 behind the replicator.ttlSweep flag, off by default. We soak it on staging for a week, then promote it one region at a time.",
    ),
  ),
  {
    type: "bulletList",
    content: [
      listItem("Aaron ships 0.25.1, the release notes and the rollback runbook."),
      listItem("Mara runs the staging soak, including the Thursday load test."),
      listItem("Dev promotes eu-west on Monday and us-east on Wednesday."),
      listItem("Lena watches the lag graph for a day after each promotion."),
      listItem("Sam keeps the 0.24.3 snapshot readable for two releases."),
    ],
  },
  contextDetails(
    paragraph(
      text("The stall reproduces whenever the sweep overlaps a burst of writes: "),
      cited("We see the same stall on our replica when the sweep overlaps.", MARA_REPLY),
    ),
    paragraph(
      text("Rocicorp proposed the flag so the fix can soak first: "),
      cited("We'll ship the fix behind a flag in 0.25.1.", AARON_REPLY),
    ),
    ...Array.map(LONG_POST_PARAGRAPHS, (value) => paragraph(text(value))),
  ),
);

interface DecisionResourcesOptions {
  readonly title: string;
  readonly document: ViewResources["decisions"][string]["document"];
  readonly owners: ReadonlyArray<ViewAuthor>;
}

const decisionResources = ({ title, document, owners }: DecisionResourcesOptions) =>
  ({
    ...NO_RESOURCES,
    quotes: DECISION_QUOTES,
    decisions: {
      [DECISION.id]: { document, title, status: "current", decidedAt: DECISION.resolvedAt, owners },
    },
  }) satisfies ViewResources;

const turnAt = (index: number) => new Date(CHAT_STARTED_AT + index * TURN_GAP_MS).toISOString();

interface PromptTurnOptions {
  readonly index: number;
  readonly author: ViewAuthor;
  readonly prompt: string;
  readonly fileIds?: ReadonlyArray<string>;
}

const promptTurn = ({ index, author, prompt, fileIds = [] }: PromptTurnOptions) =>
  ({
    _tag: "user",
    id: `turn_${index}`,
    createdAt: turnAt(index),
    author,
    content: prose(prompt),
    fileIds,
  }) satisfies ChatTurnWire;

const answerTurn = (index: number, parts: ReadonlyArray<ChatPartWire>) =>
  ({
    _tag: "assistant",
    id: `turn_${index}`,
    createdAt: turnAt(index),
    parts,
  }) satisfies ChatTurnWire;

const markdown = (...lines: ReadonlyArray<string>) =>
  ({ _tag: "text", markdown: Array.join(lines, "\n") }) satisfies ChatPartWire;

const TABLES_ANSWER = markdown(
  "Here's where the upgrade stands:",
  "",
  "| Region | Status | What changed | Owner |",
  "| --- | --- | --- | --- |",
  "| eu-west | Recovered | Replica lag dropped from 40s to under a second once the sweep batched its deletes. | Mara |",
  "| us-east | Watching | The retry ran clean, but `packages/zero-cache/src/services/ttl.ts` still logs a slow query on cold starts. | Aaron |",
  "| ap-south | Pending | Waiting for the next maintenance window. | Dev |",
  "",
  "Two ways to keep the stall from coming back:",
  "",
  "| Option | Tradeoff |",
  "| --- | --- |",
  "| Batch deletes | Keeps lag flat, but a failed batch retries the whole window. |",
  "| Throttle the sweep | Simple to ship, though the backlog grows during peak hours. |",
);

const picsum = (seed: string) => `https://picsum.photos/seed/${seed}/1200/800`;

const CHAT_FILES = {
  filetrace: {
    kind: "image",
    name: "trace.png",
    mimeType: "image/png",
    size: 182_004,
    width: 1200,
    height: 800,
    url: picsum("public-trace"),
  },
  filegraph: {
    kind: "image",
    name: "lag-graph.png",
    mimeType: "image/png",
    size: 96_120,
    width: 1200,
    height: 800,
    url: picsum("public-graph"),
  },
  filereport: {
    kind: "file",
    name: "incident-report.pdf",
    mimeType: "application/pdf",
    size: 48_213,
    url: "/public-links/story/files/filereport",
  },
  filerepro: {
    kind: "video",
    name: "repro.mp4",
    mimeType: "video/mp4",
    size: 8_400_000,
    width: 1280,
    height: 720,
    url: "/public-links/story/files/filerepro",
    thumbnailUrl: picsum("public-repro"),
  },
} satisfies ViewResources["files"];

const CHAT_RESOURCES = {
  ...NO_RESOURCES,
  files: CHAT_FILES,
  mentions: {
    [connectViewMentionKey({ itemType: "person", id: AARON.id })]: {
      kind: "person",
      name: AARON.name,
      avatarUrl: AARON.avatarUrl,
    },
    [connectViewMentionKey({ itemType: "post", id: CONVERSATION.id })]: {
      kind: "post",
      title: CONVERSATION.title,
      viewerPath: "",
      author: CONVERSATION.author,
      replyCount: CONVERSATION.replyCount,
      createdAt: CONVERSATION.createdAt,
    },
  },
} satisfies ViewResources;

const STALL_ANSWER = markdown(
  "## Where the stall stands",
  "",
  `<Mention type="person" id="${AARON.id}" /> traced the stall to the TTL sweep holding the replication lock under load. The rollout is tracked in <Mention type="conversation" id="${CONVERSATION.id}" />.`,
  "",
  "- Staging has run the patched build for three nights without a stall.",
  "- eu-west is next, once 0.25.1 ships with the flag.",
  "- Rolling back to 0.24.3 is tested and takes about ten minutes.",
  "",
  "| Region | Build | Stalls this week |",
  "| --- | --- | --- |",
  "| Staging | 0.25.1-rc.2 | 0 |",
  "| eu-west | 0.24.3 | 4 |",
  "| us-east | 0.24.3 | 2 |",
  "",
  '<Callout variant="warning" title="Keep the old snapshot">',
  "Keep the 0.24.3 snapshot until every region has run a clean overnight sweep.",
  "</Callout>",
  "",
  '<Chart kind="bar" title="Stalls per night on eu-west" unit="stalls">',
  '<Point label="Mon" value={1} />',
  '<Point label="Tue" value={3} />',
  '<Point label="Wed" value={0} />',
  '<Point label="Thu" value={2} />',
  "</Chart>",
  "",
  '<Image assetId="filegraph" title="lag-graph.png" alt="Replica lag before and after the patch" />',
  "",
  "To turn the flag on locally, set it in the replicator config:",
  "",
  "```ts",
  "export const REPLICATOR_FLAGS = { ttlSweep: true, sweepBatchSize: 500 };",
  "```",
  "",
  'Sweeps that hold a lock while they evict are a known cause of stalls in TTL caches. <Cite url="https://redis.io/docs/latest/develop/reference/eviction/" />',
);

const PULL_REQUEST_ANSWER = markdown(
  "I opened a pull request that turns `ttlSweep` on for staging only, and added the rollback steps to the runbook. The checks passed on the first run.",
  "",
  "1. `config/staging.ts` sets the flag.",
  "2. `docs/runbooks/replicator.md` covers the rollback to 0.24.3.",
);

const CHAT_TURNS = [
  promptTurn({
    index: 0,
    author: MARA,
    prompt: "Where does the eviction stall stand, and what's left before 0.25.1 ships?",
    fileIds: Object.keys(CHAT_FILES),
  }),
  answerTurn(1, [
    { _tag: "step", title: "Searched Reintersect", icon: "search", count: 2 },
    { _tag: "step", title: "Read files", icon: "file", count: 1 },
    STALL_ANSWER,
  ]),
  promptTurn({
    index: 2,
    author: MARA,
    prompt:
      "Open a pull request that turns the flag on for staging, and update the rollback runbook.",
  }),
  answerTurn(3, [
    { _tag: "step", title: "Searched the code", icon: "folderSearch", count: 1 },
    { _tag: "step", title: "Read files", icon: "file", count: 3 },
    { _tag: "step", title: "Edited files", icon: "pencil", count: 2 },
    { _tag: "step", title: "Ran a command", icon: "terminal", count: 2 },
    { _tag: "step", title: "Used GitHub", icon: "github", count: 1 },
    { _tag: "step", title: "Opened a pull request", icon: "pullRequest", count: 1 },
    PULL_REQUEST_ANSWER,
  ]),
];

const LONG_CHAT_PROMPTS = [
  "Summarise the replicator incidents from the last month.",
  "Which of them came from the TTL sweep?",
  "Draft the timeline for the postmortem.",
  "What would a safer sweep schedule look like?",
  "Compare that with what Rocicorp proposed.",
  "Write the rollout checklist for eu-west.",
  "What should we watch on the lag graph after each region?",
  "Draft the note to Rocicorp confirming the plan.",
];

const longAnswer = (prompt: string, index: number) =>
  markdown(
    `### ${prompt}`,
    "",
    "The sweep walks every expired key while it holds the replication lock, so writes queue behind it until it finishes.",
    "",
    "| Night | Region | Keys swept | Lock held | Writes queued | Replica lag at peak | Outcome |",
    "| --- | --- | --- | --- | --- | --- | --- |",
    `| ${index + 1} | eu-west | 1,240,000 | 38s | 14,200 | 52s | Stalled until restart |`,
    `| ${index + 2} | us-east | 860,000 | 21s | 6,900 | 24s | Recovered on its own |`,
    "",
    "```ts",
    "export const sweepSchedule = { batchSize: 500, pauseBetweenBatchesMs: 50, maxLockHoldMs: 2_000, regions: ['eu-west', 'us-east', 'ap-south'] };",
    "```",
  );

const LONG_CHAT_TURNS = Array.flatMap(LONG_CHAT_PROMPTS, (prompt, index) => [
  promptTurn({ index: index * 2, author: MARA, prompt }),
  answerTurn(index * 2 + 1, [
    { _tag: "step", title: "Searched Reintersect", icon: "search", count: index + 1 },
    longAnswer(prompt, index),
  ]),
]);

const MULTI_PARTICIPANT_TURNS = [
  promptTurn({
    index: 0,
    author: MARA,
    prompt: "Which window works for the 0.25 replicator upgrade?",
  }),
  answerTurn(1, [
    markdown(
      "Thursday at 09:00 UTC is the quietest window this week. Staging can go first on Tuesday.",
    ),
  ]),
  promptTurn({ index: 2, author: DEV, prompt: "Does Thursday clash with the billing migration?" }),
  answerTurn(3, [
    { _tag: "step", title: "Searched Reintersect", icon: "search", count: 1 },
    markdown("No. The billing migration moved to the following Monday, so Thursday is clear."),
  ]),
  promptTurn({
    index: 4,
    author: LENA,
    prompt: "Then draft the announcement for the upgrade window.",
  }),
  answerTurn(5, [
    markdown(
      "**Replicator upgrade, Thursday 09:00 UTC.** Expect up to five minutes of read-only time. Staging goes first on Tuesday.",
    ),
  ]),
];

const PASSPORT = makePassportFixture(PASSPORT_FIXTURES.noPhoto);

const PASSPORT_SALT = "passport_story_salt";

const BEARER: ViewAuthor = { ...MARA, id: PASSPORT.bearer.memberId, name: PASSPORT.bearer.name };

const passportLink = (showPeople: boolean) =>
  ({
    ...linkBase(BEARER.name),
    circle: null,
    sharer: BEARER,
    kind: "passport",
    payload: { passport: scrubPassport(PASSPORT, { showPeople, salt: PASSPORT_SALT }), showPeople },
  }) satisfies PublicLinkEncoded;

export const PUBLIC_LINK_STORY_FIXTURES = {
  post: {
    ...linkBase(CONVERSATION.title),
    kind: "post",
    payload: {
      conversation: { ...CONVERSATION, fromChat: false },
      replies: replyPage(CONVERSATION_REPLIES),
    },
  },
  postWithoutReplies: {
    ...linkBase(CONVERSATION.title),
    link: { title: CONVERSATION.title, snapshotAt: SNAPSHOT_AT, includeReplies: false },
    kind: "post",
    payload: {
      conversation: {
        ...CONVERSATION,
        fromChat: false,
        replyCount: 0,
        participants: [CONVERSATION.author],
      },
      replies: null,
    },
  },
  longPost: {
    ...linkBase(LONG_POST_TITLE),
    kind: "post",
    payload: {
      conversation: {
        ...LONG_CONVERSATION,
        fromChat: false,
        title: LONG_POST_TITLE,
        content: prose(...LONG_POST_PARAGRAPHS),
        fileIds: [],
        replyCount: Array.filter(LONG_POST_ROWS, (row) => row.kind === "reply").length,
      },
      replies: replyPage(LONG_POST_ROWS),
    },
  },
  postWithTables: {
    ...linkBase(TABLES_POST_TITLE),
    link: { title: TABLES_POST_TITLE, snapshotAt: SNAPSHOT_AT, includeReplies: false },
    kind: "post",
    payload: {
      conversation: {
        ...CONVERSATION,
        fromChat: false,
        title: TABLES_POST_TITLE,
        content: TABLES_POST_CONTENT,
        fileIds: [],
        replyCount: 0,
        participants: [CONVERSATION.author],
      },
      replies: null,
    },
  },
  decision: {
    ...linkBase(DECISION.title),
    kind: "decision",
    payload: {
      decision: DECISION,
      post: { title: CONVERSATION.title, author: CONVERSATION.author },
      resources: decisionResources({
        title: DECISION.title,
        document: DECISION_DOCUMENT,
        owners: [MARA, AARON],
      }),
    },
  },
  longDecision: {
    ...linkBase(LONG_DECISION_TITLE),
    kind: "decision",
    payload: {
      decision: { ...DECISION, title: LONG_DECISION_TITLE },
      post: { title: LONG_POST_TITLE, author: LONG_CONVERSATION.author },
      resources: decisionResources({
        title: LONG_DECISION_TITLE,
        document: LONG_DECISION_DOCUMENT,
        owners: [MARA, AARON, DEV, LENA, SAM],
      }),
    },
  },
  chat: {
    ...linkBase("Where the eviction stall stands"),
    circle: null,
    kind: "agentChat",
    payload: {
      agent: { name: "Claude Code", seed: "agent_claude_code", harness: "claudeCode" },
      owner: MARA,
      turns: CHAT_TURNS,
      resources: CHAT_RESOURCES,
    },
  },
  longChat: {
    ...linkBase("Replicator incidents, the postmortem and the eu-west rollout plan for 0.25.1"),
    circle: null,
    kind: "agentChat",
    payload: {
      agent: { name: "Codex", seed: "agent_codex", harness: "codex" },
      owner: MARA,
      turns: LONG_CHAT_TURNS,
      resources: NO_RESOURCES,
    },
  },
  chatWithTables: {
    ...linkBase("Where the 0.25.1 upgrade stands"),
    circle: null,
    kind: "agentChat",
    payload: {
      agent: { name: "Claude Code", seed: "agent_claude_code", harness: "claudeCode" },
      owner: MARA,
      turns: [
        promptTurn({
          index: 0,
          author: MARA,
          prompt: "Give me a table of where each region stands before the upgrade window.",
        }),
        answerTurn(1, [
          { _tag: "step", title: "Searched Reintersect", icon: "search", count: 2 },
          TABLES_ANSWER,
        ]),
      ],
      resources: NO_RESOURCES,
    },
  },
  multiParticipantChat: {
    ...linkBase("Planning the Thursday upgrade window"),
    circle: null,
    kind: "agentChat",
    payload: {
      agent: { name: "Claude Code", seed: "agent_claude_code", harness: "claudeCode" },
      owner: MARA,
      turns: MULTI_PARTICIPANT_TURNS,
      resources: NO_RESOURCES,
    },
  },
  passport: passportLink(false),
  passportWithPeople: passportLink(true),
} satisfies Record<string, PublicLinkEncoded>;
