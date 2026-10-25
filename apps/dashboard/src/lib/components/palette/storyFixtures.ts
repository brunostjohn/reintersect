import type { CallSummaryDocumentKind } from "@reintersect/effect/types";
import type {
  ActionSearchResult,
  AgentConversationSearchResult,
  CallSearchResult,
  CallTurnSearchResult,
  CircleSearchResult,
  DecisionSearchResult,
  FileSearchResult,
  ImportedMessageSearchResult,
  LinkSearchResult,
  MemberSearchResult,
  PostSearchResult,
  ReplySearchResult,
} from "$lib/search/types";
import Bell from "@lucide/svelte/icons/bell";
import House from "@lucide/svelte/icons/house";
import Plus from "@lucide/svelte/icons/plus";
import Settings from "@lucide/svelte/icons/settings";
import { Match } from "effect";
import { askRow } from "$lib/search/state.svelte";
import { resultKey } from "$lib/search/types";
import { postCountsFixture } from "$lib/story/turnStateFixtures";

const MINUTE_MS = 60 * 1000;
const HOUR_MS = 60 * MINUTE_MS;
const STORY_NOW = Date.UTC(2026, 8, 23, 12);

const PRODUCT_CIRCLE = {
  id: "circle-product",
  name: "Product",
  slug: "product",
  emoji: "🌱",
  description: "Roadmap, launches, and the decisions behind them.",
};

export const STORY_POST: PostSearchResult = {
  key: resultKey("post", "post-launch"),
  kind: "post",
  id: "post-launch",
  title: "Launch plan for the search palette",
  context: PRODUCT_CIRCLE.name,
  teamId: PRODUCT_CIRCLE.id,
  circleSlug: PRODUCT_CIRCLE.slug,
  circleEmoji: PRODUCT_CIRCLE.emoji,
  circleName: PRODUCT_CIRCLE.name,
  author: { kind: "member", name: "Ada Lovelace", avatarUrl: null },
  snippet: [
    { text: "…we ship the ", highlighted: false },
    { text: "palette", highlighted: true },
    { text: " behind the flag first", highlighted: false },
  ],
};

export const STORY_REPLY: ReplySearchResult = {
  key: resultKey("reply", "reply-launch"),
  kind: "reply",
  id: "reply-launch",
  title: "Agreed, but the palette needs the frecency boost before we announce it.",
  context: PRODUCT_CIRCLE.name,
  teamId: PRODUCT_CIRCLE.id,
  postId: "post-launch",
  postTitle: "Launch plan for the search palette",
  chat: false,
  circleSlug: PRODUCT_CIRCLE.slug,
  circleEmoji: PRODUCT_CIRCLE.emoji,
  circleName: PRODUCT_CIRCLE.name,
  author: { kind: "member", name: "Grace Hopper", avatarUrl: null },
  snippet: [
    { text: "…needs the ", highlighted: false },
    { text: "frecency", highlighted: true },
    { text: " boost before we announce it", highlighted: false },
  ],
};

const STORY_APP_AVATAR_SVG = [
  '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 32 32">',
  '<circle cx="16" cy="16" r="16" fill="#0ea5e9"/>',
  "</svg>",
].join("");

export const STORY_APP_POST: PostSearchResult = {
  ...STORY_POST,
  key: resultKey("post", "post-deploy"),
  id: "post-deploy",
  title: "Deploy finished for the search palette",
  author: {
    kind: "app",
    name: "Deploy bot",
    avatarUrl: `data:image/svg+xml,${encodeURIComponent(STORY_APP_AVATAR_SVG)}`,
  },
  snippet: undefined,
};

export const STORY_DERIVED_POST: PostSearchResult = {
  ...STORY_POST,
  key: resultKey("post", "post-planning-call"),
  id: "post-planning-call",
  title: "Weekly planning call moved to Tuesday at 10am",
  author: null,
  derived: true,
  snippet: undefined,
};

export const STORY_CHAT_MESSAGE: ReplySearchResult = {
  ...STORY_REPLY,
  key: resultKey("reply", "chat-message-launch"),
  id: "chat-message-launch",
  title: "Can we ship the palette behind the flag on Thursday?",
  postId: undefined,
  postTitle: undefined,
  chat: true,
  snippet: undefined,
};

export const STORY_VOICE_MEMO_MESSAGE: ReplySearchResult = {
  ...STORY_CHAT_MESSAGE,
  key: resultKey("reply", "chat-message-memo"),
  id: "chat-message-memo",
  title: "Pricing page timing",
  snippet: [
    { text: "Pricing page timing.\n[0:15] Priya Raman: we should hold the ", highlighted: false },
    { text: "annual", highlighted: true },
    { text: " discount until the copy is final", highlighted: false },
  ],
};

export const STORY_FILED_CHAT_MESSAGE: ReplySearchResult = {
  ...STORY_CHAT_MESSAGE,
  key: resultKey("reply", "chat-message-filed"),
  id: "chat-message-filed",
  postId: STORY_REPLY.postId,
  postTitle: STORY_REPLY.postTitle,
};

export const STORY_APP_REPLY: ReplySearchResult = {
  ...STORY_REPLY,
  key: resultKey("reply", "reply-alert"),
  id: "reply-alert",
  title: "Error rate for the palette search endpoint is back under 1%.",
  author: { kind: "app", name: "Alerts", avatarUrl: null },
  snippet: undefined,
};

export const STORY_EXTERNAL_POST: PostSearchResult = {
  ...STORY_POST,
  key: resultKey("post", "post-sync-rollout"),
  id: "post-sync-rollout",
  title: "Sync engine rollout for the palette",
  author: {
    kind: "external",
    name: "Aaron Boodman",
    avatarUrl: `data:image/svg+xml,${encodeURIComponent(STORY_APP_AVATAR_SVG)}`,
    workspaceName: "Rocicorp",
    peerKind: "slack",
  },
  snippet: undefined,
};

export const STORY_EXTERNAL_REPLY: ReplySearchResult = {
  ...STORY_REPLY,
  key: resultKey("reply", "reply-acme"),
  id: "reply-acme",
  title: "Acme can take the palette beta next week.",
  author: {
    kind: "external",
    name: "Wile Coyote",
    avatarUrl: null,
    workspaceName: "Acme",
    peerKind: "reintersect",
  },
  snippet: undefined,
};

export const STORY_DECIDED_POST: PostSearchResult = {
  ...STORY_POST,
  key: resultKey("post", "post-pricing"),
  id: "post-pricing",
  title: "Pricing for the team plan",
  decidedAt: STORY_NOW - 3 * HOUR_MS,
  snippet: undefined,
};

export const STORY_MEMBER: MemberSearchResult = {
  key: resultKey("member", "member-grace"),
  kind: "member",
  id: "member-grace",
  title: "Grace Hopper",
  context: "Design engineer",
  subtitle: "Design engineer",
};

export const STORY_CIRCLE: CircleSearchResult = {
  key: resultKey("circle", PRODUCT_CIRCLE.id),
  kind: "circle",
  id: PRODUCT_CIRCLE.id,
  title: PRODUCT_CIRCLE.name,
  context: PRODUCT_CIRCLE.description,
  slug: PRODUCT_CIRCLE.slug,
  emoji: PRODUCT_CIRCLE.emoji,
};

export const STORY_DECISION: DecisionSearchResult = {
  key: resultKey("decision", "post-sync"),
  kind: "decision",
  id: "post-sync",
  title: "Use Zero for dashboard reads",
  context: PRODUCT_CIRCLE.name,
  teamId: PRODUCT_CIRCLE.id,
  postId: "post-sync",
  decisionId: "decision-sync",
  circleSlug: PRODUCT_CIRCLE.slug,
  circleName: PRODUCT_CIRCLE.name,
};

export const STORY_IMAGE_FILE: FileSearchResult = {
  key: resultKey("file", "upload-missing-image"),
  kind: "file",
  id: "upload-missing-image",
  title: "palette-mock.png",
  context: PRODUCT_CIRCLE.name,
  mimeType: "image/png",
  assetKind: "image",
  caption: "Palette mock with the ask row promoted",
  postId: STORY_POST.id,
  circleSlug: PRODUCT_CIRCLE.slug,
  circleName: PRODUCT_CIRCLE.name,
};

export const STORY_PDF_FILE: FileSearchResult = {
  ...STORY_IMAGE_FILE,
  key: resultKey("file", "upload-brief"),
  id: "upload-brief",
  title: "search-brief.pdf",
  context: "Agent chat",
  mimeType: "application/pdf",
  assetKind: "pdf",
  caption: null,
  postId: undefined,
  circleSlug: undefined,
  circleName: undefined,
  conversationId: "chat-ranking",
};

export const STORY_EXCERPT_FILE: FileSearchResult = {
  ...STORY_PDF_FILE,
  key: resultKey("file", "upload-rollout"),
  id: "upload-rollout",
  title: "rollout-notes.pdf",
  snippet: [{ text: "…ship the palette behind the flag first, then…", highlighted: false }],
};

export const STORY_PAGE_MATCH_FILE: FileSearchResult = {
  ...STORY_PDF_FILE,
  key: resultKey("file", "upload-pricing"),
  id: "upload-pricing",
  title: "pricing-review.pdf",
  part: { kind: "page", number: 3, label: "Page 3" },
  snippet: [{ text: "…the team tier moves to annual billing only…", highlighted: false }],
};

export const STORY_SHEET_MATCH_FILE: FileSearchResult = {
  ...STORY_IMAGE_FILE,
  key: resultKey("file", "upload-budget"),
  id: "upload-budget",
  title: "q3-budget.xlsx",
  mimeType: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  assetKind: "spreadsheet",
  caption: null,
  part: { kind: "sheet", number: 2, label: "Budget" },
  snippet: [{ text: "Contractors, 42,000, approved", highlighted: false }],
};

const STORY_LINK_THUMBNAIL = `data:image/svg+xml,${encodeURIComponent(
  '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64"><rect width="64" height="64" fill="#1f1d2b"/><circle cx="22" cy="24" r="9" fill="#9068f7"/><path d="M0 64 24 38l14 14 10-8 16 20Z" fill="#c2b5fd"/></svg>',
)}`;

export const STORY_LINK: LinkSearchResult = {
  key: resultKey("link", "resource-runes"),
  kind: "link",
  id: "resource-runes",
  title: "Introducing runes",
  context: "Svelte",
  url: "https://svelte.dev/blog/runes",
  host: "svelte.dev",
  siteName: "Svelte",
  excerpt: "Rethinking rethinking reactivity",
  webPageId: "page-runes",
  connectorResourceId: "resource-runes",
  thumbnailUrl: STORY_LINK_THUMBNAIL,
  favicon: { id: "favicon-svelte", key: "web/favicons/favicon-svelte/0123456789abcdef" },
  snippet: [
    { text: "…how the ", highlighted: false },
    { text: "palette", highlighted: true },
    { text: " reads signals", highlighted: false },
  ],
};

export const STORY_PLAIN_LINK: LinkSearchResult = {
  key: resultKey("link", "resource-zero"),
  kind: "link",
  id: "resource-zero",
  title: "Zero docs: queries",
  context: "zero.rocicorp.dev",
  url: "https://zero.rocicorp.dev/docs/queries",
  host: "zero.rocicorp.dev",
  siteName: "zero.rocicorp.dev",
  webPageId: "page-zero",
  connectorResourceId: "resource-zero",
  favicon: { id: "favicon-zero", key: "web/favicons/favicon-zero/0123456789abcdef" },
};

export const STORY_IMPORTED_MESSAGE: ImportedMessageSearchResult = {
  key: resultKey("importedMessage", "sam_palette"),
  kind: "importedMessage",
  id: "sam_palette",
  provider: "slack",
  title: "Can we keep the palette open after a search result is copied?",
  context: PRODUCT_CIRCLE.name,
  channelName: "product-feedback",
  circleSlug: PRODUCT_CIRCLE.slug,
  circleEmoji: PRODUCT_CIRCLE.emoji,
  circleName: PRODUCT_CIRCLE.name,
  author: { kind: "imported", name: "Kai Moreno", avatarUrl: null },
  createdAt: STORY_NOW - 30 * 24 * HOUR_MS,
  snippet: [
    { text: "Can we keep the ", highlighted: false },
    { text: "palette", highlighted: true },
    { text: " open after a search result is copied?", highlighted: false },
  ],
};

export const STORY_PROMOTED_IMPORTED_MESSAGE: ImportedMessageSearchResult = {
  ...STORY_IMPORTED_MESSAGE,
  key: resultKey("importedMessage", "sam_rollout"),
  id: "sam_rollout",
  title: "Rollout thread for the palette beta, notes from the design review inside",
  channelName: "eng",
  createdAt: Date.UTC(2025, 10, 4, 9),
  postId: "post-launch",
  snippet: undefined,
};

export const STORY_AGENT_CHAT: AgentConversationSearchResult = {
  key: resultKey("agentConversation", "chat-ranking"),
  kind: "agentConversation",
  id: "chat-ranking",
  title: "Ranking rules for mixed results",
  context: "Agent chat",
  lastMessageAt: STORY_NOW - HOUR_MS,
};

export const STORY_CALL: CallSearchResult = {
  key: resultKey("call", "call-partner-sync"),
  kind: "call",
  id: "call-partner-sync",
  title: "Partner sync",
  context: PRODUCT_CIRCLE.name,
  postId: "post-partner-launch",
  circleSlug: PRODUCT_CIRCLE.slug,
  circleName: PRODUCT_CIRCLE.name,
  startedAt: STORY_NOW - 26 * HOUR_MS,
  mirrored: false,
  snippet: [
    { text: "…the ", highlighted: false },
    { text: "checklist", highlighted: true },
    { text: " ships behind a flag for the partner cohort…", highlighted: false },
  ],
};

export const STORY_UNPLACED_CALL: CallSearchResult = {
  ...STORY_CALL,
  key: resultKey("call", "call-unplaced"),
  id: "call-unplaced",
  title: "Call",
  context: "",
  circleName: null,
  startedAt: null,
  snippet: undefined,
};

export const STORY_CALL_TURN: CallTurnSearchResult = {
  key: resultKey("callTurn", "callturn_call-partner-sync_12"),
  kind: "callTurn",
  id: "callturn_call-partner-sync_12",
  title: "So the checklist ships behind a flag for the partner cohort first, then everyone",
  context: "Partner sync",
  callId: "call-partner-sync",
  callTitle: "Partner sync",
  postId: "post-partner-launch",
  circleSlug: PRODUCT_CIRCLE.slug,
  circleName: PRODUCT_CIRCLE.name,
  moment: { part: "turn", seq: 12, speaker: "Ada Lovelace" },
  saidAt: STORY_NOW - 26 * HOUR_MS,
  snippet: [
    { text: "So the ", highlighted: false },
    { text: "checklist", highlighted: true },
    {
      text: " ships behind a flag for the partner cohort first, then everyone",
      highlighted: false,
    },
  ],
};

export const STORY_AGENT_CALL_TURN: CallTurnSearchResult = {
  ...STORY_CALL_TURN,
  key: resultKey("callTurn", "callturn_call-partner-sync_14"),
  id: "callturn_call-partner-sync_14",
  title: "I noted the checklist date as Friday",
  moment: { part: "turn", seq: 14, speaker: null },
  snippet: [
    { text: "I noted the ", highlighted: false },
    { text: "checklist", highlighted: true },
    { text: " date as Friday", highlighted: false },
  ],
};

export const STORY_MEANING_CALL_TURN: CallTurnSearchResult = {
  ...STORY_CALL_TURN,
  key: resultKey("callTurn", "callturn_call-guest_3"),
  id: "callturn_call-guest_3",
  title: "Can we hold the rollout until the review lands?",
  circleName: null,
  moment: { part: "turn", seq: 3, speaker: "Sam" },
  snippet: [{ text: "Can we hold the rollout until the review lands?", highlighted: false }],
};

export const STORY_CALL_CHAT: CallTurnSearchResult = {
  ...STORY_CALL_TURN,
  key: resultKey("callTurn", "callchat_chat-partner-doc"),
  id: "callchat_chat-partner-doc",
  title: "Dropping the partner checklist doc here so we can edit it live",
  moment: { part: "chat", messageId: "chat-partner-doc", author: "Grace Hopper" },
  saidAt: STORY_NOW - 26 * HOUR_MS + 4 * MINUTE_MS,
  snippet: [
    { text: "Dropping the partner ", highlighted: false },
    { text: "checklist", highlighted: true },
    { text: " doc here so we can edit it live", highlighted: false },
  ],
};

interface StoryCallSummaryItemOptions {
  readonly summaryKind: CallSummaryDocumentKind;
  readonly index: number;
  readonly text: string;
}

const storyCallSummaryItem = ({
  summaryKind,
  index,
  text,
}: StoryCallSummaryItemOptions): CallTurnSearchResult => ({
  ...STORY_CALL_TURN,
  key: resultKey("callTurn", `callsum_call-partner-sync_${summaryKind}_${index}`),
  id: `callsum_call-partner-sync_${summaryKind}_${index}`,
  title: text,
  moment: { part: "summary", seq: 12, summaryKind },
  snippet: [{ text, highlighted: false }],
});

export const STORY_CALL_SUMMARY_OVERVIEW = storyCallSummaryItem({
  summaryKind: "overview",
  index: 0,
  text: "Partner checklist timing\nThe team agreed to ship the checklist to the partner cohort first.",
});

export const STORY_CALL_SUMMARY_NEXT_STEP = storyCallSummaryItem({
  summaryKind: "nextStep",
  index: 2,
  text: "Ada Lovelace: Turn on the checklist flag for the partner cohort",
});

export const STORY_CALL_SUMMARY_POINT = storyCallSummaryItem({
  summaryKind: "point",
  index: 1,
  text: "The partner cohort sees the checklist a week before everyone else.",
});

export const STORY_CALL_SUMMARY_AGREEMENT = storyCallSummaryItem({
  summaryKind: "agreement",
  index: 0,
  text: "Ship the checklist behind a flag for the partner cohort first.",
});

export const STORY_CALL_SUMMARY_QUESTION = storyCallSummaryItem({
  summaryKind: "question",
  index: 0,
  text: "Sam: Who tells support before the checklist reaches everyone?",
});

export const STORY_CALL_SUMMARY_FIGURE = storyCallSummaryItem({
  summaryKind: "figure",
  index: 0,
  text: "Sam: Partner cohort: 40 workspaces",
});

export const STORY_CALL_SUMMARY_CLAIM = storyCallSummaryItem({
  summaryKind: "claim",
  index: 0,
  text: "Sam: Most partners finish the checklist in a day.",
});

export const STORY_CALL_SUMMARY_CONCERN = storyCallSummaryItem({
  summaryKind: "concern",
  index: 0,
  text: "Grace Hopper: Support hears about the checklist too late.",
});

export const STORY_CALL_SUMMARY_IDEA = storyCallSummaryItem({
  summaryKind: "idea",
  index: 0,
  text: "Ada Lovelace: Send the checklist as a weekly email.",
});

export const STORY_CALL_SUMMARY_LESSON = storyCallSummaryItem({
  summaryKind: "lesson",
  index: 0,
  text: "The last rollout skipped the support briefing.",
});

export const STORY_CALL_SUMMARY_UPDATE = storyCallSummaryItem({
  summaryKind: "update",
  index: 0,
  text: "Grace Hopper: Checklist copy is in review",
});

export const STORY_CALL_SUMMARY_QUOTE = storyCallSummaryItem({
  summaryKind: "quote",
  index: 0,
  text: "Sam: We would switch today if the checklist shipped.",
});

export const STORY_ACTION: ActionSearchResult = {
  key: resultKey("action", "new-conversation"),
  kind: "action",
  id: "new-conversation",
  title: "New conversation",
  context: "Create",
  path: ["New conversation"],
  icon: Plus,
  aliases: ["post"],
  run: () => undefined,
};

export const STORY_PAGE_ACTION: ActionSearchResult = {
  key: resultKey("action", "home"),
  kind: "action",
  id: "home",
  title: "Home",
  context: "Page",
  path: ["Home"],
  icon: House,
  aliases: ["notifications", "inbox"],
  run: () => undefined,
};

export const STORY_SETTINGS_ACTION: ActionSearchResult = {
  key: resultKey("action", "settings-personal-notifications"),
  kind: "action",
  id: "settings-personal-notifications",
  title: "Settings → Personal → Notifications",
  context: "Page",
  path: ["Settings", "Personal", "Notifications"],
  icon: Bell,
  aliases: [],
  run: () => undefined,
};

export const STORY_CIRCLE_SETTINGS_ACTION: ActionSearchResult = {
  key: resultKey("action", "circle-settings-product"),
  kind: "action",
  id: "circle-settings-product",
  title: "Settings → Circle settings → Product",
  context: "Page",
  path: ["Settings", "Circle settings", PRODUCT_CIRCLE.name],
  icon: Settings,
  emoji: PRODUCT_CIRCLE.emoji,
  aliases: [],
  run: () => undefined,
};

export const STORY_ASK = askRow("why did we pick zero for reads?");

export const STORY_EMPTY_ASK = askRow("");

const federation = (indexUid: string, score: number) => ({
  _federation: { indexUid, queriesPosition: 0, weightedRankingScore: score },
});

export const STORY_HITS = [
  {
    id: STORY_POST.id,
    titleWithoutMarkdown: STORY_POST.title,
    contentWithoutMarkdown: "Once the palette is stable we ship it behind the flag first.",
    author: { name: "Ada Lovelace" },
    circle: PRODUCT_CIRCLE,
    _matchesPosition: { contentWithoutMarkdown: [{ start: 9, length: 7 }] },
    ...federation("posts", 0.92),
  },
  {
    id: "post-pricing",
    titleWithoutMarkdown: STORY_DECIDED_POST.title,
    decidedAt: STORY_DECIDED_POST.decidedAt,
    author: { name: "Ada Lovelace" },
    circle: PRODUCT_CIRCLE,
    ...federation("posts", 0.81),
  },
  {
    id: "decision-sync",
    postId: STORY_DECISION.postId,
    title: STORY_DECISION.title,
    circle: PRODUCT_CIRCLE,
    ...federation("decisions", 0.78),
  },
  {
    id: STORY_MEMBER.id,
    name: STORY_MEMBER.title,
    subtitle: "Design engineer",
    ...federation("members", 0.74),
  },
  { ...PRODUCT_CIRCLE, ...federation("circles", 0.7) },
  {
    id: STORY_IMAGE_FILE.id,
    kind: "image",
    fileName: STORY_IMAGE_FILE.title,
    mimeType: "image/png",
    caption: STORY_IMAGE_FILE.caption,
    source: "post",
    teamId: PRODUCT_CIRCLE.id,
    postId: { id: STORY_POST.id, circle: PRODUCT_CIRCLE.id },
    ...federation("assets", 0.66),
  },
  {
    id: STORY_PDF_FILE.id,
    kind: "pdf",
    fileName: STORY_PDF_FILE.title,
    mimeType: "application/pdf",
    source: "agent_conversation",
    conversationId: STORY_AGENT_CHAT.id,
    ...federation("assets", 0.6),
  },
  {
    id: "link_runes",
    connectorResourceId: STORY_LINK.connectorResourceId,
    webPageId: STORY_LINK.webPageId,
    url: STORY_LINK.url,
    host: STORY_LINK.host,
    title: STORY_LINK.title,
    siteName: STORY_LINK.siteName,
    description: "Rethinking how the palette reads signals",
    excerpt: "Runes are symbols that influence the Svelte compiler.",
    thumbnailUrl: STORY_LINK.thumbnailUrl,
    _matchesPosition: { description: [{ start: 22, length: 7 }] },
    ...federation("links", 0.64),
  },
  {
    id: "link_zero",
    connectorResourceId: STORY_PLAIN_LINK.connectorResourceId,
    webPageId: STORY_PLAIN_LINK.webPageId,
    url: STORY_PLAIN_LINK.url,
    host: STORY_PLAIN_LINK.host,
    title: STORY_PLAIN_LINK.title,
    siteName: "",
    description: "",
    excerpt: "Queries read synced rows for the palette and every list.",
    ...federation("links", 0.52),
  },
  {
    id: STORY_IMPORTED_MESSAGE.id,
    teamId: PRODUCT_CIRCLE.id,
    provider: STORY_IMPORTED_MESSAGE.provider,
    circle: PRODUCT_CIRCLE,
    sourceChannelName: STORY_IMPORTED_MESSAGE.channelName,
    authorName: "Kai Moreno",
    authorKind: "imported",
    kind: "message",
    text: STORY_IMPORTED_MESSAGE.title,
    replyCount: 0,
    createdAt: Math.floor(STORY_IMPORTED_MESSAGE.createdAt / 1000),
    _matchesPosition: { text: [{ start: 16, length: 7 }] },
    ...federation("importedMessages", 0.55),
  },
  {
    id: STORY_AGENT_CHAT.id,
    title: STORY_AGENT_CHAT.title,
    summary: "How should the palette rank a chat Zero and Meilisearch both return?",
    updatedAt: Math.floor((STORY_AGENT_CHAT.lastMessageAt ?? STORY_NOW) / 1000),
    _matchesPosition: { summary: [{ start: 15, length: 7 }] },
    ...federation("agentConversations", 0.58),
  },
];

const STORY_CALL_MATCH = "checklist";

const STORY_CALL_SUMMARY = "The checklist ships behind a flag for the partner cohort first.";

const matchPositionsOf = (field: string, text: string) => {
  const start = text.indexOf(STORY_CALL_MATCH);

  return start === -1
    ? {}
    : { _matchesPosition: { [field]: [{ start, length: STORY_CALL_MATCH.length }] } };
};

const callMomentHit = (result: CallTurnSearchResult, score: number) => ({
  id: result.id,
  callId: result.callId,
  postId: result.postId,
  teamSlug: result.circleSlug,
  title: result.callTitle,
  text: result.title,
  createdAt: result.saidAt,
  ...Match.value(result.moment).pipe(
    Match.discriminatorsExhaustive("part")({
      turn: ({ seq, speaker }) => ({
        kind: "turn",
        speakerName: speaker,
        summaryKind: null,
        segmentSeq: seq,
        messageId: null,
      }),
      chat: ({ messageId, author }) => ({
        kind: "chat",
        speakerName: author,
        summaryKind: null,
        segmentSeq: null,
        messageId,
      }),
      summary: ({ seq, summaryKind }) => ({
        kind: "summary",
        speakerName: null,
        summaryKind,
        segmentSeq: seq,
        messageId: null,
      }),
    }),
  ),
  ...matchPositionsOf("text", result.title),
  ...federation("calls", score),
});

export const STORY_CALL_HITS = [
  {
    id: `call_${STORY_CALL.id}`,
    kind: "call",
    callId: STORY_CALL.id,
    postId: STORY_CALL.postId,
    teamSlug: STORY_CALL.circleSlug,
    title: STORY_CALL.title,
    text: STORY_CALL_SUMMARY,
    createdAt: STORY_CALL.startedAt ?? STORY_NOW,
    speakerName: null,
    summaryKind: null,
    segmentSeq: null,
    messageId: null,
    ...matchPositionsOf("text", STORY_CALL_SUMMARY),
    ...federation("calls", 0.72),
  },
  callMomentHit(STORY_CALL_SUMMARY_NEXT_STEP, 0.9),
  callMomentHit(STORY_CALL_SUMMARY_AGREEMENT, 0.86),
  callMomentHit(STORY_CALL_TURN, 0.8),
  callMomentHit(STORY_CALL_CHAT, 0.76),
  callMomentHit(STORY_AGENT_CALL_TURN, 0.68),
  callMomentHit(STORY_CALL_SUMMARY_FIGURE, 0.55),
];

export const STORY_ZERO_POSTS = [
  {
    id: STORY_POST.id,
    aiGeneratedTitle: STORY_POST.title,
    team: PRODUCT_CIRCLE,
    author: {
      id: "member-ada",
      kind: "member",
      member: { id: "member-ada", user: { name: "Ada Lovelace", image: null } },
    },
  },
];

export const STORY_ZERO_MENTION_POST = {
  id: STORY_POST.id,
  teamId: PRODUCT_CIRCLE.id,
  title: {
    type: "doc",
    content: [{ type: "paragraph", content: [{ type: "text", text: STORY_POST.title }] }],
  },
  content: { type: "doc", content: [] },
  ...postCountsFixture({ id: STORY_POST.id, commentCount: 6 }),
  createdAt: STORY_NOW - HOUR_MS,
  team: PRODUCT_CIRCLE,
  author: { id: STORY_MEMBER.id, user: { id: "user-ada", name: "Ada Lovelace", image: null } },
};

export const STORY_ZERO_AGENT_CHATS = [
  {
    id: STORY_AGENT_CHAT.id,
    title: STORY_AGENT_CHAT.title,
    lastMessageAt: STORY_AGENT_CHAT.lastMessageAt,
  },
];

export const STORY_PEOPLE = [
  {
    id: STORY_MEMBER.id,
    subtitle: "Design engineer",
    user: { name: STORY_MEMBER.title, image: null },
  },
];

export const STORY_CIRCLES = [{ role: "member", team: PRODUCT_CIRCLE }];

export const STORY_RECENT_SEARCHES = [
  {
    id: "search-recent-post",
    query: "launch",
    type: "post",
    createdAt: STORY_NOW - HOUR_MS,
    selectedPostId: STORY_POST.id,
    selectedPost: STORY_ZERO_POSTS[0],
  },
  {
    id: "search-recent-member",
    query: "grace",
    type: "member",
    createdAt: STORY_NOW - 2 * HOUR_MS,
    selectedMemberId: STORY_MEMBER.id,
    selectedMember: STORY_PEOPLE[0],
  },
  {
    id: "search-recent-file",
    query: "mock",
    type: "file",
    createdAt: STORY_NOW - 3 * HOUR_MS,
    selectedFileUploadId: STORY_IMAGE_FILE.id,
    selectedFileUpload: {
      id: STORY_IMAGE_FILE.id,
      fileName: STORY_IMAGE_FILE.title,
      mimeType: STORY_IMAGE_FILE.mimeType,
      agentConversationId: null,
    },
    selectedPostId: STORY_POST.id,
    selectedPost: STORY_ZERO_POSTS[0],
  },
];
