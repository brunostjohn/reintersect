// i18n-ignore-file: story fixture content stands in for user-authored posts and names
import type {
  ViewAuthor,
  ViewCircle,
  ViewConversation,
  ViewConversationSummary,
  ViewDecision,
  ViewEventRow,
  ViewerStartForm,
  ViewReaction,
  ViewReply,
  ViewReplyRow,
  ViewResources,
} from "./types";
import { CONNECT_VIEW_REACTION_NAME_LIMIT } from "@reintersect/effect/schema/connectView";
import { Array } from "effect";
import { constVoid } from "effect/Function";
import { EMPTY_VIEWER_RESOURCES } from "./viewerResources";

export const STORY_HREF = "#";

export const STORY_START: ViewerStartForm = { action: STORY_HREF, enhance: constVoid };

export const STORY_BACKEND_URL = "https://api.example.com";

export const storyHref = () => STORY_HREF;

export const storyNavigate = () => Promise.resolve();

const STORY_REACTOR_NAMES = [
  "Mara Quinn",
  "Aaron Boodman · Rocicorp",
  "Dev Patel",
  "Lena Ortiz",
  "Sam Reyes · Rocicorp",
  "Priya Raman",
  "Tom Becker · Slack",
  "Ines Moreau",
  "Kenji Watanabe · Rocicorp",
  "Ruth Adler",
  "Omar Haddad",
  "Grace Lin · Slack",
  "Felix Wagner",
  "Nora Kelly",
  "Marco Rossi · Rocicorp",
  "Hana Sato",
  "Leo Martins",
  "Ava Brooks · Slack",
  "Yusuf Demir",
  "Clara Novak",
];

export const storyReaction = (emoji: string, count: number) =>
  ({
    emoji,
    count,
    names: Array.take(STORY_REACTOR_NAMES, Math.min(count, CONNECT_VIEW_REACTION_NAME_LIMIT)),
  }) satisfies ViewReaction;

export const AARON: ViewAuthor = {
  id: "actor_aaron",
  name: "Aaron Boodman",
  avatarUrl: null,
  kind: "external",
  workspaceName: "Rocicorp",
  peerKind: "slack",
};

export const MARA: ViewAuthor = {
  id: "actor_mara",
  name: "Mara Quinn",
  avatarUrl: null,
  kind: "member",
  workspaceName: "Acme",
  peerKind: null,
};

const DEV: ViewAuthor = { ...MARA, id: "actor_dev", name: "Dev Patel" };

const LENA: ViewAuthor = { ...MARA, id: "actor_lena", name: "Lena Ortiz" };

const SAM: ViewAuthor = { ...AARON, id: "actor_sam", name: "Sam Reyes" };

const DEPLOYBOT: ViewAuthor = {
  id: "actor_deploybot",
  name: "Deploybot",
  avatarUrl: null,
  kind: "app",
  workspaceName: null,
  peerKind: null,
};

export const ACTIVE_CIRCLE: ViewCircle = {
  connectionId: "conn_story",
  circleName: "Rocicorp",
  circleEmoji: "🤝",
  circleDescription: "Sync engine partnership: incidents, releases and the upgrade calendar.",
  bannerUrl: null,
  bannerSeed: "rocicorp",
  hostOrganizationId: "org_acme",
  hostWorkspaceName: "Acme",
  hostWorkspaceLogoUrl: null,
  peers: [
    {
      id: "peer_slack",
      organizationId: null,
      name: "Rocicorp",
      kind: "slack",
      status: "active",
      avatarUrl: null,
    },
  ],
  memberCount: 7,
  members: [MARA, DEV, LENA],
  recentAuthors: [AARON, MARA],
  status: "active",
  endedAt: null,
  conversationCount: 3,
  decisionCount: 1,
};

export const WORKSPACE_PEER_CIRCLE: ViewCircle = {
  ...ACTIVE_CIRCLE,
  circleName: "Northwind launch",
  circleDescription: null,
  peers: [
    {
      id: "peer_northwind",
      organizationId: "org_northwind",
      name: "Northwind",
      kind: "reintersect",
      status: "active",
      avatarUrl: null,
    },
  ],
};

export const PAUSED_CIRCLE: ViewCircle = { ...ACTIVE_CIRCLE, status: "paused" };

export const DISCONNECTED_CIRCLE: ViewCircle = {
  ...ACTIVE_CIRCLE,
  status: "disconnected",
  endedAt: "2026-09-20T10:00:00.000Z",
  peers: [
    {
      id: "peer_slack",
      organizationId: null,
      name: "Rocicorp",
      kind: "slack",
      status: "disconnected",
      avatarUrl: null,
    },
  ],
};

export const EMPTY_CIRCLE: ViewCircle = {
  ...ACTIVE_CIRCLE,
  circleDescription: null,
  memberCount: 1,
  members: [MARA],
  recentAuthors: [],
  conversationCount: 0,
  decisionCount: 0,
};

export const LONG_NAME_CIRCLE: ViewCircle = {
  ...ACTIVE_CIRCLE,
  circleName: "Rocicorp sync engine partnership and incident follow-ups",
  circleDescription:
    "Everything we run with Rocicorp: incident reviews, release coordination, the upgrade calendar for every replicator, and the shared runbook for eviction storms.",
  hostWorkspaceName: "Acme Engineering and Partnerships Group",
};

const paragraph = (text: string) => ({
  type: "paragraph",
  content: [{ type: "text", text }],
});

const doc = (...texts: ReadonlyArray<string>) => ({
  type: "doc",
  content: Array.map(texts, paragraph),
});

export const DECISION: ViewDecision = {
  id: "decision_1",
  title: "Ship the eviction fix in 0.25.1 behind a flag",
  summary: "Rocicorp ships the fix; we enable the flag on staging first and report back.",
  resolvedAt: "2026-09-27T17:00:00.000Z",
  url: "https://example.com/connect/conn_story/key/c/post_1#decision",
};

const STALL_BASE = {
  id: "post_1",
  title: "zero-cache stalls after a TTL eviction under load",
  author: AARON,
  createdAt: "2026-09-26T09:12:00.000Z",
  editedAt: null,
  lastActivityAt: "2026-09-27T16:40:00.000Z",
  replyCount: 7,
  decision: DECISION,
  reactions: [storyReaction("👀", 3)],
};

const UPGRADE_BASE = {
  id: "post_2",
  title: "Upgrade window for the 0.25 replicator",
  author: MARA,
  createdAt: "2026-09-25T11:00:00.000Z",
  editedAt: "2026-09-25T11:20:00.000Z",
  lastActivityAt: "2026-09-26T08:05:00.000Z",
  replyCount: 1,
  decision: null,
  reactions: [],
};

const QUESTION_BASE = {
  id: "post_3",
  title: "Question about custom mutators and server overrides",
  author: AARON,
  createdAt: "2026-09-24T14:30:00.000Z",
  editedAt: null,
  lastActivityAt: "2026-09-24T14:30:00.000Z",
  replyCount: 0,
  decision: null,
  reactions: [],
};

export const DECIDED_SUMMARY: ViewConversationSummary = {
  ...STALL_BASE,
  preview: doc("Since Tuesday the cache stops answering after the TTL sweep runs under load."),
  participants: [MARA, AARON, DEV],
};

export const LONG_PREVIEW_SUMMARY: ViewConversationSummary = {
  ...UPGRADE_BASE,
  preview: doc(
    "We'd like to move the 0.25 replicator upgrade to the Thursday window.",
    "Staging goes first on Tuesday, then production after the smoke tests pass.",
    "If anything regresses we roll back to 0.24.3 and keep the old snapshot for a week.",
    "Let us know if Thursday clashes with anything on your side.",
    "We can also do the following Monday.",
  ),
  participants: [AARON],
};

export const UNANSWERED_SUMMARY: ViewConversationSummary = {
  ...QUESTION_BASE,
  preview: doc("Can a server override return a different shape than the client mutator?"),
  participants: [],
};

export const CONVERSATIONS = [DECIDED_SUMMARY, LONG_PREVIEW_SUMMARY, UNANSWERED_SUMMARY];

const CONVERSATION_RESOURCES: ViewResources = {
  ...EMPTY_VIEWER_RESOURCES,
  files: {
    file_report: {
      kind: "file",
      name: "incident-report.pdf",
      mimeType: "application/pdf",
      size: 48_213,
      url: "/connect/asset/conn_story/asset-key/file_report",
    },
  },
  decisions: {
    [DECISION.id]: {
      document: doc(
        "Rocicorp ships the fix in 0.25.1 behind a flag.",
        "We enable the flag on staging first and report back before production.",
      ),
      title: DECISION.title,
      status: "current",
      decidedAt: DECISION.resolvedAt,
      owners: [MARA, AARON],
    },
  },
  slack: { post_1: { originChannelName: "rocicorp-partners" } },
  chat: { post_1: { provider: "slack", originChannelName: "rocicorp-partners" } },
};

interface StoryReplyOptions {
  readonly id: string;
  readonly author: ViewAuthor;
  readonly text: string;
  readonly createdAt: string;
  readonly sortPath: string;
  readonly root?: string;
  readonly reactions?: ViewReply["reactions"];
  readonly editedAt?: string;
}

const storyReply = ({
  id,
  author,
  text,
  createdAt,
  sortPath,
  root,
  reactions = [],
  editedAt,
}: StoryReplyOptions): ViewReply => ({
  kind: "reply",
  id,
  author,
  content: doc(text),
  createdAt,
  editedAt: editedAt ?? null,
  repliesToId: root ?? null,
  reactions,
  fileIds: [],
  sortPath,
  depth: root === undefined ? 0 : 1,
  rootReplyId: root ?? id,
});

export const RESOLVED_EVENT: ViewEventRow = {
  kind: "event",
  id: "event_resolved",
  sortPath: "0003",
  createdAt: "2026-09-27T17:00:00.000Z",
  actor: MARA,
  eventKind: "postResolved",
  decisionId: DECISION.id,
};

export const MENTIONED_EVENT: ViewEventRow = {
  kind: "event",
  id: "event_mentioned",
  sortPath: "0004",
  createdAt: "2026-09-28T08:30:00.000Z",
  actor: AARON,
  eventKind: "postMentioned",
  source: {
    postId: "post_2",
    title: "Upgrade window for the 0.25 replicator",
    viewerPath: STORY_HREF,
    replyId: null,
  },
};

export const MARA_REPLY = storyReply({
  id: "reply_1",
  author: MARA,
  text: "Thanks. We see the same stall on our replica when the sweep overlaps.",
  createdAt: "2026-09-26T10:02:00.000Z",
  sortPath: "0001",
  reactions: [storyReaction("👍", 2), storyReaction("🎉", 1)],
});

export const AARON_REPLY = storyReply({
  id: "reply_2",
  author: AARON,
  text: "We'll ship the fix behind a flag in 0.25.1.",
  createdAt: "2026-09-27T16:40:00.000Z",
  sortPath: "0002",
});

export const NESTED_REPLIES: ReadonlyArray<ViewReply> = [
  AARON_REPLY,
  storyReply({
    id: "reply_2_a",
    author: LENA,
    text: "Is the flag on by default in 0.25.1, or do we opt in?",
    createdAt: "2026-09-27T17:05:00.000Z",
    sortPath: "0002.0001",
    root: "reply_2",
  }),
  storyReply({
    id: "reply_2_b",
    author: SAM,
    text: "Opt in. It flips to default in 0.26.",
    createdAt: "2026-09-27T17:20:00.000Z",
    sortPath: "0002.0002",
    root: "reply_2",
    editedAt: "2026-09-27T17:22:00.000Z",
  }),
];

export const CONVERSATION: ViewConversation = {
  ...STALL_BASE,
  replyCount: 2,
  content: {
    type: "doc",
    content: [
      paragraph("Since Tuesday the cache stops answering after the TTL sweep runs under load."),
      paragraph("Attaching the incident report from our side."),
      { type: "file", attrs: { id: "file_report", title: "incident-report.pdf" } },
    ],
  },
  fileIds: ["file_report"],
  callIds: [],
  participants: [MARA, AARON],
  resources: CONVERSATION_RESOURCES,
};

export const CONVERSATION_REPLIES: ReadonlyArray<ViewReplyRow> = [MARA_REPLY, AARON_REPLY];

export const QUIET_CONVERSATION: ViewConversation = {
  ...QUESTION_BASE,
  content: doc("Can a server override return a different shape than the client mutator?"),
  fileIds: [],
  callIds: [],
  participants: [],
  resources: EMPTY_VIEWER_RESOURCES,
};

const LONG_REPLY_TEXT = [
  "Here's the timeline from our side, in order.",
  "The sweep kicked in at 02:14 and the replica fell behind within a minute.",
  "Restarting the cache cleared it, but it came back the next night.",
  "Pinning the TTL to 30 minutes stopped it for now.",
  "Rolling the flag out to one region first sounds right.",
  "Agreed, and we'll watch the lag graph for a day before the next region.",
  "Staging looks clean after the patch.",
  "Production region one is on the flag.",
  "No stalls overnight in region one.",
  "Region two tonight then.",
  "Region two is clean too.",
  "Closing this out once the release notes are up.",
];

const THREAD_AUTHORS = [MARA, AARON, DEV, SAM];

export const storySortPath = (...segments: ReadonlyArray<number>) =>
  segments.map((segment) => String(segment).padStart(4, "0")).join(".");

export const storyThread = (index: number) => {
  const id = `reply_long_${index}`;
  const createdAt = new Date(Date.parse("2026-09-26T10:00:00.000Z") + index * 3_600_000);
  const root = storyReply({
    id,
    author: Array.unsafeGet(THREAD_AUTHORS, index % THREAD_AUTHORS.length),
    text: Array.unsafeGet(LONG_REPLY_TEXT, index % LONG_REPLY_TEXT.length),
    createdAt: createdAt.toISOString(),
    sortPath: storySortPath(index + 1),
    reactions: index % 3 === 0 ? [storyReaction("👍", index + 1)] : [],
    editedAt: index === 2 ? createdAt.toISOString() : undefined,
  });

  return index % 4 === 1
    ? [
        root,
        storyReply({
          id: `${id}_a`,
          author: LENA,
          text: "Following up on this one in the thread.",
          createdAt: createdAt.toISOString(),
          sortPath: storySortPath(index + 1, 1),
          root: id,
        }),
        storyReply({
          id: `${id}_b`,
          author: AARON,
          text: "Thanks, that answers it.",
          createdAt: createdAt.toISOString(),
          sortPath: storySortPath(index + 1, 2),
          root: id,
        }),
      ]
    : [root];
};

export const LONG_REPLIES: ReadonlyArray<ViewReplyRow> = [
  ...Array.flatMap(LONG_REPLY_TEXT, (_, index) => storyThread(index)),
  { ...RESOLVED_EVENT, sortPath: storySortPath(LONG_REPLY_TEXT.length + 1) },
  { ...MENTIONED_EVENT, sortPath: storySortPath(LONG_REPLY_TEXT.length + 2) },
  storyReply({
    id: "reply_app",
    author: DEPLOYBOT,
    text: "0.25.1 deployed to every region.",
    createdAt: "2026-09-28T09:00:00.000Z",
    sortPath: storySortPath(LONG_REPLY_TEXT.length + 3),
  }),
];

export const LONG_CONVERSATION: ViewConversation = {
  ...CONVERSATION,
  id: "post_long",
  replyCount: Array.filter(LONG_REPLIES, (row) => row.kind === "reply").length,
  editedAt: "2026-09-26T09:40:00.000Z",
  participants: [MARA, AARON, DEV, SAM, LENA],
};

export const UNRENDERABLE_CONVERSATION: ViewConversation = {
  ...QUIET_CONVERSATION,
  id: "post_unrenderable",
  content: { type: "doc", content: [{ type: "notANodeTheViewerKnows" }] },
};
