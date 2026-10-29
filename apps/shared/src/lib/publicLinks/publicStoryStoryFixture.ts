import type { ViewAuthor, ViewResources } from "@reintersect/connect-svelte/types";
import type { PublicChatTurnSchema } from "@reintersect/effect/types/publicLink";
import type {
  PublicStoryBlockWire,
  PublicStoryConversationsWire,
  PublicStoryLinkWire,
  PublicStoryMessageWire,
  PublicStoryQuoteAttrsWire,
  PublicStoryRegionWire,
} from "$lib/publicLinks/story/types";
import { MARA, QUIET_CONVERSATION } from "@reintersect/connect-svelte/fixtures";
import { PUBLIC_STORY_QUOTE_NODE } from "@reintersect/effect/types/publicLink";
import { Array } from "effect";

type ChatTurnWire = typeof PublicChatTurnSchema.Encoded;

type Node = Record<string, unknown>;

const SNAPSHOT_AT = "2026-10-24T09:00:00.000Z";

const RUN_STARTED_AT = Date.parse("2026-10-21T15:12:00.000Z");

const MESSAGE_GAP_MS = 70_000;

const NO_RESOURCES = QUIET_CONVERSATION.resources;

const THEO: ViewAuthor = { ...MARA, id: "actor_theo", name: "Theo Park" };

const INES: ViewAuthor = { ...MARA, id: "actor_ines", name: "Ines Moreau" };

const DEV: ViewAuthor = { ...MARA, id: "actor_dev", name: "Dev Patel" };

const LENA: ViewAuthor = { ...MARA, id: "actor_lena", name: "Lena Ortiz" };

const MOBILE = { name: "Mobile", emoji: "📱" };

const DESIGN = { name: "Design", emoji: "🎨" };

const picsum = (seed: string) => `https://picsum.photos/seed/${seed}/1200/800`;

const text = (value: string, marks?: ReadonlyArray<Node>) =>
  marks === undefined ? { type: "text", text: value } : { type: "text", text: value, marks };

const paragraph = (...content: ReadonlyArray<Node>) => ({ type: "paragraph", content });

const doc = (...content: ReadonlyArray<Node>) => ({ type: "doc", content });

const said = (speaker: string, words: string) =>
  paragraph(text(`${speaker}: `, [{ type: "bold" }]), text(words));

const listItem = (value: string) => ({ type: "listItem", content: [paragraph(text(value))] });

const at = (index: number) => new Date(RUN_STARTED_AT + index * MESSAGE_GAP_MS).toISOString();

interface ProseOptions {
  readonly id: string;
  readonly region: PublicStoryRegionWire;
  readonly machine: boolean;
  readonly node: Node;
}

const prose = ({ id, region, machine, node }: ProseOptions) =>
  ({ _tag: "prose", id, region, machine, content: doc(node) }) satisfies PublicStoryBlockWire;

const machineLine = (id: string, region: PublicStoryRegionWire, line: string) =>
  prose({ id, region, machine: true, node: paragraph(text(line)) });

const storyQuote = (attrs: PublicStoryQuoteAttrsWire, ...lines: ReadonlyArray<Node>) => ({
  type: PUBLIC_STORY_QUOTE_NODE,
  attrs,
  content: lines,
});

interface MessageOptions {
  readonly id: string;
  readonly author: ViewAuthor;
  readonly index: number;
  readonly words: string;
  readonly fileIds?: ReadonlyArray<string>;
}

const message = ({ id, author, index, words, fileIds = [] }: MessageOptions) =>
  ({
    id,
    author,
    createdAt: at(index),
    content: doc(paragraph(text(words))),
    fileIds,
  }) satisfies PublicStoryMessageWire;

const STORY_FILES = {
  filebeta: {
    kind: "image",
    name: "beta-crashes.png",
    mimeType: "image/png",
    size: 142_880,
    width: 1200,
    height: 800,
    url: picsum("story-beta"),
  },
  filescreens: {
    kind: "image",
    name: "store-screens.png",
    mimeType: "image/png",
    size: 311_402,
    width: 1200,
    height: 800,
    url: picsum("story-screens"),
  },
  filechecklist: {
    kind: "file",
    name: "release-checklist.pdf",
    mimeType: "application/pdf",
    size: 58_331,
    url: "/public-links/story/files/filechecklist",
  },
  filedemo: {
    kind: "video",
    name: "onboarding-demo.mp4",
    mimeType: "video/mp4",
    size: 9_200_000,
    width: 1280,
    height: 720,
    url: "/public-links/story/files/filedemo",
    thumbnailUrl: picsum("story-demo"),
  },
} satisfies ViewResources["files"];

const STORY_RESOURCES = {
  ...NO_RESOURCES,
  files: STORY_FILES,
  videos: {
    filedemo: {
      status: "Ready",
      playbackId: null,
      tokens: null,
      expiresAt: null,
      posterUrl: picsum("story-demo"),
      aspectRatio: "16:9",
      durationMs: 42_000,
      viewerPath: "",
    },
  },
} satisfies ViewResources;

const NOW = [
  machineLine(
    "block_now_beta",
    "now",
    "Build 214 is with forty beta testers and crash-free sessions are above 99%. App Store review is the last step before the October 30 launch.",
  ),
  machineLine(
    "block_now_scope",
    "now",
    "Push notifications ship in this release. Offline drafts move to 1.1 so the date holds.",
  ),
];

const HEADING = prose({
  id: "block_heading",
  region: "body",
  machine: false,
  node: { type: "heading", attrs: { level: 2 }, content: [text("How we got here")] },
});

const MOVED = prose({
  id: "block_moved",
  region: "body",
  machine: true,
  node: paragraph(
    text(
      "Theo moved the launch from the 23rd to the 30th once the push entitlement came through late. Review now has its own line in the ",
    ),
    text("release checklist", [{ type: "bold" }]),
    text(", and the team is following "),
    text("Apple's review guidelines", [
      { type: "link", attrs: { href: "https://developer.apple.com/app-store/review/" } },
    ]),
    text(" for the store listing."),
  ),
});

const INES_QUOTE = prose({
  id: "block_quote_ines",
  region: "body",
  machine: true,
  node: storyQuote(
    { kind: "message", author: { name: INES.name, avatarUrl: null }, place: MOBILE, at: at(4) },
    paragraph(
      text("If review takes longer than five days we hold the press note, not the launch."),
    ),
  ),
});

const BETA_RUN = {
  _tag: "messageRun",
  id: "block_run_beta",
  region: "body",
  circle: MOBILE,
  messages: [
    message({
      id: "message_build",
      author: THEO,
      index: 0,
      words: "Build 214 is up on TestFlight.",
    }),
    message({
      id: "message_crashes",
      author: THEO,
      index: 1,
      words: "Crash-free sessions are at 99.6% after the first day.",
      fileIds: ["filebeta"],
    }),
    message({
      id: "message_notes",
      author: INES,
      index: 3,
      words: "Great, I'll send the beta notes to the testers tonight.",
    }),
  ],
} satisfies PublicStoryBlockWire;

const memoLine = (speaker: string, words: string) => ({ speaker, probable: false, text: words });

const guessedLine = (speaker: string, words: string) => ({
  ...memoLine(speaker, words),
  probable: true,
});

const MEMO_RUN = {
  _tag: "messageRun",
  id: "block_run_memo",
  region: "body",
  circle: MOBILE,
  messages: [
    {
      ...message({
        id: "message_memo",
        author: THEO,
        index: 5,
        words: "Notes from the review call with Acme.",
      }),
      memos: [
        {
          lines: [
            memoLine(THEO.name, "Quick one before Thursday's review call."),
            memoLine(THEO.name, "Apple flagged the push permission copy, so the build waits."),
            guessedLine("Sam Lee", "I can send them the revised copy tonight."),
            memoLine("Voice 3", "And support needs the help article before the 30th."),
            memoLine(THEO.name, "Then the date holds."),
          ],
        },
      ],
    },
    message({
      id: "message_memo_pending",
      author: INES,
      index: 6,
      words: "Voice memo (0:42)",
    }),
  ],
} satisfies PublicStoryBlockWire;

const SCOPE_LIST = prose({
  id: "block_scope",
  region: "body",
  machine: true,
  node: {
    type: "bulletList",
    content: [
      listItem("Push notifications: in build 214"),
      listItem("Offline drafts: moved to 1.1"),
      listItem("Store listing: screenshots done, copy in review"),
    ],
  },
});

const SCREENS_NOTE = prose({
  id: "block_screens_note",
  region: "body",
  machine: false,
  node: paragraph(
    text("Marketing needs the final screenshots by Monday. These are the ones we picked:"),
  ),
});

const SCREENS = prose({
  id: "block_screens",
  region: "body",
  machine: false,
  node: {
    type: "image",
    attrs: {
      id: "filescreens",
      src: "filescreens",
      title: "store-screens.png",
      width: 1200,
      height: 800,
    },
  },
});

const LISTING_RUN = {
  _tag: "agentRun",
  id: "block_run_listing",
  region: "body",
  title: "Store listing copy",
  agent: { name: "Claude Code", seed: "agent_claude_code", harness: "claudeCode" },
  turns: [
    {
      _tag: "user",
      id: "turn_listing_ask",
      createdAt: at(10),
      author: LENA,
      content: doc(paragraph(text("Draft the App Store description for the 1.0 launch."))),
      fileIds: [],
    },
    {
      _tag: "assistant",
      id: "turn_listing_answer",
      createdAt: at(11),
      parts: [
        { _tag: "step", title: "Searched Reintersect", icon: "search", count: 2 },
        {
          _tag: "text",
          markdown:
            "**Acme, now in your pocket.** Plan the week, share drafts and get a nudge when someone needs you.\n\n- Push notifications for mentions and replies\n- Works with your existing Acme workspace",
        },
      ],
    },
  ] satisfies ReadonlyArray<ChatTurnWire>,
} satisfies PublicStoryBlockWire;

const CALL_QUOTE = prose({
  id: "block_quote_call",
  region: "body",
  machine: true,
  node: storyQuote(
    { kind: "call", author: null, place: null, at: at(20) },
    said(THEO.name, "Review usually takes two days for an update like this."),
    said(INES.name, "Then we keep the 30th and tell support on Monday."),
  ),
});

const CONVERSATIONS = {
  _tag: "conversations",
  id: "block_live_conversations",
  region: "live",
  items: [
    {
      id: "post_beta",
      title: "TestFlight beta feedback",
      phase: "doing",
      whereStands: "Ten testers hit the login loop. The fix is in build 215.",
      circle: MOBILE,
    },
    {
      id: "post_push_copy",
      title: "Push notification copy",
      phase: "agreed",
      whereStands: null,
      circle: DESIGN,
    },
    {
      id: "post_press",
      title: "Launch press note",
      phase: "waiting",
      whereStands: "Waiting on legal to approve the customer quote.",
      circle: null,
    },
  ],
} satisfies PublicStoryBlockWire;

const DECISIONS = {
  _tag: "decisions",
  id: "block_live_decisions",
  region: "live",
  items: [
    {
      id: "decision_date",
      title: "Launch 1.0 on October 30",
      summary: "Ship on the 30th and move offline drafts to 1.1.",
      decidedAt: "2026-10-02T16:00:00.000Z",
      circle: MOBILE,
    },
    {
      id: "decision_icon",
      title: "Use the new app icon",
      summary: null,
      decidedAt: "2026-10-08T11:30:00.000Z",
      circle: DESIGN,
    },
  ],
} satisfies PublicStoryBlockWire;

const HISTORY = [
  machineLine(
    "block_history_moved",
    "history",
    "Oct 2: the launch moved from October 23 to October 30 to wait for the push entitlement.",
  ),
  machineLine(
    "block_history_stack",
    "history",
    "Sep 18: the team chose React Native for the first release.",
  ),
];

const FULL_BLOCKS = [
  ...NOW,
  HEADING,
  MOVED,
  INES_QUOTE,
  BETA_RUN,
  SCOPE_LIST,
  SCREENS_NOTE,
  SCREENS,
  LISTING_RUN,
  CALL_QUOTE,
  CONVERSATIONS,
  DECISIONS,
  ...HISTORY,
];

const MEDIA_BLOCKS = [
  machineLine("block_media_intro", "body", "The demo and the checklist went out with the beta."),
  prose({
    id: "block_media_video",
    region: "body",
    machine: false,
    node: {
      type: "video",
      attrs: { id: "filedemo", title: "onboarding-demo.mp4", size: 9_200_000, type: "video/mp4" },
    },
  }),
  prose({
    id: "block_media_file",
    region: "body",
    machine: false,
    node: {
      type: "file",
      attrs: {
        id: "filechecklist",
        title: "release-checklist.pdf",
        size: 58_331,
        type: "application/pdf",
      },
    },
  }),
  prose({
    id: "block_media_gone",
    region: "body",
    machine: false,
    node: { type: "image", attrs: { id: "filegone", src: "filegone", title: "deleted.png" } },
  }),
  SCREENS,
  BETA_RUN,
];

const CALL_BLOCKS = [
  CALL_QUOTE,
  prose({
    id: "block_quote_call_chat",
    region: "body",
    machine: true,
    node: storyQuote(
      { kind: "callMessage", author: { name: DEV.name, avatarUrl: null }, place: null, at: at(21) },
      paragraph(text("I'll book the review slot with Apple right after this call.")),
    ),
  }),
  prose({
    id: "block_quote_recap",
    region: "body",
    machine: true,
    node: storyQuote(
      { kind: "callSummary", author: null, place: null, at: null },
      paragraph(text("The team agreed to keep the October 30 date and brief support on Monday.")),
    ),
  }),
  prose({
    id: "block_quote_video",
    region: "body",
    machine: true,
    node: storyQuote(
      { kind: "video", author: null, place: null, at: null },
      paragraph(text("Tap the bell to choose which circles can notify you.")),
    ),
  }),
];

const LONG_TITLE =
  "Mobile app launch, the App Store review timeline and what support needs before the October 30 release window";

const LONG_STANDS =
  "Build 214 is with forty beta testers, crash-free sessions are above 99% and push notifications are in. App Store review is the last step, the press note waits on legal, and support gets the new help articles on Monday so the October 30 date holds even if review runs long.";

const LONG_CONVERSATIONS = {
  ...CONVERSATIONS,
  items: Array.makeBy(20, (index): PublicStoryConversationsWire["items"][number] => ({
    id: `post_long_${index}`,
    title: `Beta feedback round ${index + 1}: login, sync and notification settings`,
    phase: index % 3 === 0 ? "waiting" : "doing",
    whereStands: "Testers confirmed the fix on build 215, and two reports are still open.",
    circle: MOBILE,
  })),
} satisfies PublicStoryBlockWire;

const LONG_BODY = Array.makeBy(6, (index) =>
  machineLine(
    `block_long_${index}`,
    "body",
    "The sweep of beta reports turned up the same login loop on older iPads, so Theo pinned the fix to build 215 and asked the testers who hit it to update before the weekend. Support has a draft article for anyone who still sees it after updating.",
  ),
);

const TABLE = prose({
  id: "block_long_table",
  region: "body",
  machine: true,
  node: {
    type: "table",
    content: [
      {
        type: "tableRow",
        content: [
          { type: "tableHeader", content: [paragraph(text("Build"))] },
          { type: "tableHeader", content: [paragraph(text("Testers"))] },
          { type: "tableHeader", content: [paragraph(text("Crash-free"))] },
        ],
      },
      {
        type: "tableRow",
        content: [
          { type: "tableCell", content: [paragraph(text("213"))] },
          { type: "tableCell", content: [paragraph(text("12"))] },
          { type: "tableCell", content: [paragraph(text("97.1%"))] },
        ],
      },
      {
        type: "tableRow",
        content: [
          { type: "tableCell", content: [paragraph(text("214"))] },
          { type: "tableCell", content: [paragraph(text("40"))] },
          { type: "tableCell", content: [paragraph(text("99.6%"))] },
        ],
      },
    ],
  },
});

const linkOf = (title: string) => ({
  link: { title, snapshotAt: SNAPSHOT_AT, includeReplies: false },
  workspace: { name: "Acme", logoUrl: null, seed: "org_acme" },
  circle: MOBILE,
  sharer: MARA,
  kind: "story" as const,
});

const MASTHEAD = {
  emoji: "🚀",
  title: "Mobile app launch",
  phase: "doing",
  whereStands:
    "Build 214 is with forty beta testers. App Store review is the last step before the October 30 launch.",
  people: [MARA, THEO, INES, DEV, LENA],
} satisfies PublicStoryLinkWire["payload"]["masthead"];

export const PUBLIC_STORY_STORY_FIXTURES = {
  story: {
    ...linkOf(MASTHEAD.title),
    payload: { masthead: MASTHEAD, blocks: FULL_BLOCKS, resources: STORY_RESOURCES },
  },
  noStands: {
    ...linkOf(MASTHEAD.title),
    circle: null,
    payload: {
      masthead: { ...MASTHEAD, whereStands: null },
      blocks: FULL_BLOCKS,
      resources: STORY_RESOURCES,
    },
  },
  untitled: {
    ...linkOf(""),
    payload: {
      masthead: { emoji: null, title: "", phase: "discussing", whereStands: null, people: [] },
      blocks: NOW,
      resources: NO_RESOURCES,
    },
  },
  long: {
    ...linkOf(LONG_TITLE),
    payload: {
      masthead: { ...MASTHEAD, title: LONG_TITLE, whereStands: LONG_STANDS },
      blocks: [...NOW, ...LONG_BODY, TABLE, BETA_RUN, LONG_CONVERSATIONS, DECISIONS, ...HISTORY],
      resources: STORY_RESOURCES,
    },
  },
  runDropped: {
    ...linkOf(MASTHEAD.title),
    payload: {
      masthead: MASTHEAD,
      blocks: Array.filter(FULL_BLOCKS, (block) => block !== BETA_RUN && block !== INES_QUOTE),
      resources: STORY_RESOURCES,
    },
  },
  empty: {
    ...linkOf(MASTHEAD.title),
    payload: {
      masthead: { ...MASTHEAD, people: [] },
      blocks: [],
      resources: NO_RESOURCES,
    },
  },
  media: {
    ...linkOf(MASTHEAD.title),
    payload: { masthead: MASTHEAD, blocks: MEDIA_BLOCKS, resources: STORY_RESOURCES },
  },
  agentRun: {
    ...linkOf(MASTHEAD.title),
    payload: {
      masthead: MASTHEAD,
      blocks: [...NOW, LISTING_RUN],
      resources: NO_RESOURCES,
    },
  },
  callQuotes: {
    ...linkOf(MASTHEAD.title),
    payload: { masthead: MASTHEAD, blocks: CALL_BLOCKS, resources: NO_RESOURCES },
  },
  memos: {
    ...linkOf(MASTHEAD.title),
    payload: { masthead: MASTHEAD, blocks: [...NOW, MEMO_RUN], resources: NO_RESOURCES },
  },
} satisfies Record<string, PublicStoryLinkWire>;
