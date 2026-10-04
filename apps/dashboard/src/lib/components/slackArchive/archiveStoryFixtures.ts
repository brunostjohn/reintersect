import type { ArchiveFile, ArchiveMessage } from "./archiveGrouping";

export const STORY_CIRCLE_SLUG = "engineering";

const DAY_MS = 86_400_000;
const MINUTE_MS = 60_000;
const STORY_NOW = new Date(2026, 8, 18, 10, 30).getTime();

export const STORY_CHANNELS = [
  { slackChannelId: "C01ENG", name: "eng" },
  { slackChannelId: "C02INC", name: "incident-2026-03" },
  { slackChannelId: "C03DEP", name: "deploys" },
];

const person = (id: string, displayName: string) => ({
  id: `person-${id}`,
  importId: "import-story",
  slackUserId: `U${id.toUpperCase()}`,
  slackTeamId: null,
  displayName,
  realName: displayName,
  title: "",
  avatarUrl: null,
  avatarKey: null,
  isBot: false,
  isDeleted: false,
  isGuest: false,
  isAdmin: false,
  isPlaceholder: false,
  tz: null,
  matchedUserId: null,
  matchedMemberId: null,
  actorId: null,
  inviteDecision: "invite" as const,
  inviteStatus: "invited" as const,
  invitationId: null,
  invitedAt: null,
  createdAt: STORY_NOW,
  updatedAt: STORY_NOW,
});

export const STORY_PEOPLE = {
  maya: person("maya", "Maya Chen"),
  omar: person("omar", "Omar Haddad"),
};

const paragraph = (text: string) => ({
  type: "doc",
  content: [{ type: "paragraph", content: [{ type: "text", text }] }],
});

interface StoryMessageOptions {
  id: string;
  text: string;
  createdAt: number;
  author?: ArchiveMessage["author"];
  channel?: (typeof STORY_CHANNELS)[number];
  overrides?: Partial<ArchiveMessage>;
}

export const storyMessage = ({
  id,
  text,
  createdAt,
  author = STORY_PEOPLE.maya,
  channel = STORY_CHANNELS[0],
  overrides = {},
}: StoryMessageOptions): ArchiveMessage => ({
  id,
  organizationId: "organization-story",
  importId: "import-story",
  teamId: "team-story",
  slackChannelId: channel?.slackChannelId ?? "C01ENG",
  slackChannelName: channel?.name ?? "eng",
  ts: `${createdAt / 1000}.000100`,
  threadTs: null,
  kind: "message",
  authorId: author?.id ?? null,
  authorSlackUserId: author?.slackUserId ?? null,
  content: paragraph(text),
  plainText: text,
  reactions: [],
  replyCount: 0,
  latestReplyAt: null,
  editedAt: null,
  pinned: false,
  outsideWindow: false,
  postId: null,
  commentId: null,
  promotedAt: null,
  createdAt,
  importedAt: STORY_NOW,
  author,
  files: [],
  ...overrides,
});

export const storyFile = (overrides: Partial<ArchiveFile> = {}): ArchiveFile => ({
  id: "file-story",
  messageId: "message-files",
  importId: "import-story",
  slackFileId: "F01",
  position: 0,
  name: "latency-dashboard.png",
  mimetype: "image/png",
  sizeBytes: 482_000,
  mode: "hosted",
  permalink: "https://example.slack.com/files/U01/F01/latency-dashboard.png",
  status: "pending",
  fileUploadId: null,
  createdAt: STORY_NOW,
  updatedAt: STORY_NOW,
  ...overrides,
});

const YESTERDAY = STORY_NOW - DAY_MS;

export const STORY_THREAD_PARENT = storyMessage({
  id: "message-thread",
  text: "Rolling back the cache change. p95 doubled after the deploy.",
  createdAt: YESTERDAY,
  author: STORY_PEOPLE.omar,
  channel: STORY_CHANNELS[1],
  overrides: {
    kind: "threadParent",
    threadTs: `${YESTERDAY / 1000}.000100`,
    replyCount: 2,
    latestReplyAt: YESTERDAY + 20 * MINUTE_MS,
    reactions: [
      { name: "eyes", unicode: "👀", count: 3, slackUserIds: ["UMAYA", "UOMAR"] },
      { name: "shipit", unicode: null, count: 1, slackUserIds: ["UMAYA"] },
    ],
  },
});

export const STORY_REPLIES = [
  storyMessage({
    id: "reply-1",
    text: "Confirmed on my side. The warm-up job never ran.",
    createdAt: YESTERDAY + 4 * MINUTE_MS,
    channel: STORY_CHANNELS[1],
    overrides: { kind: "threadReply", threadTs: STORY_THREAD_PARENT.threadTs },
  }),
  storyMessage({
    id: "reply-2",
    text: "Rollback is out. Numbers are back to normal.",
    createdAt: YESTERDAY + 20 * MINUTE_MS,
    author: STORY_PEOPLE.omar,
    channel: STORY_CHANNELS[1],
    overrides: { kind: "threadReply", threadTs: STORY_THREAD_PARENT.threadTs },
  }),
];

export const STORY_FEED = [
  storyMessage({
    id: "message-1",
    text: "Morning. Shipping the search index rebuild today.",
    createdAt: YESTERDAY - 3 * DAY_MS,
  }),
  storyMessage({
    id: "message-2",
    text: "It runs behind the flag first.",
    createdAt: YESTERDAY - 3 * DAY_MS + 2 * MINUTE_MS,
  }),
  STORY_THREAD_PARENT,
  storyMessage({
    id: "message-promoted",
    text: "Should we keep the old endpoint for another sprint?",
    createdAt: STORY_NOW - 40 * MINUTE_MS,
    author: STORY_PEOPLE.omar,
    overrides: {
      kind: "threadParent",
      threadTs: `${(STORY_NOW - 40 * MINUTE_MS) / 1000}.000100`,
      replyCount: 6,
      latestReplyAt: STORY_NOW - 10 * MINUTE_MS,
      postId: "post-story",
    },
  }),
  storyMessage({
    id: "message-files",
    text: "Dashboard from this morning.",
    createdAt: STORY_NOW - 5 * MINUTE_MS,
    overrides: {
      files: [
        storyFile(),
        storyFile({
          id: "file-story-2",
          slackFileId: "F02",
          position: 1,
          name: "rollback-notes.pdf",
          mimetype: "application/pdf",
          sizeBytes: 91_000,
        }),
      ],
    },
  }),
];
