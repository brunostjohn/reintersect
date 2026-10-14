import type { CustomEmojiRecord } from "@reintersect/tiptap-svelte";
import type { ArchiveFile, ArchiveMessage } from "./archiveGrouping";

export const STORY_CIRCLE_SLUG = "engineering";

const DAY_MS = 86_400_000;
const MINUTE_MS = 60_000;
const STORY_NOW = new Date(2026, 8, 18, 10, 30).getTime();

export const STORY_CHANNELS = [
  { sourceChannelId: "C01ENG", name: "eng" },
  { sourceChannelId: "C02INC", name: "incident-2026-03" },
  { sourceChannelId: "C03DEP", name: "deploys" },
];

const person = (id: string, displayName: string) => ({
  id: `person-${id}`,
  importId: "import-story",
  sourceUserId: `U${id.toUpperCase()}`,
  sourceWorkspaceId: null,
  username: null,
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
  suggestedMemberId: null,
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
  provider: "slack",
  teamId: "team-story",
  sourceChannelId: channel?.sourceChannelId ?? "C01ENG",
  sourceChannelName: channel?.name ?? "eng",
  sourceMessageId: `${createdAt / 1000}.000100`,
  sourceThreadId: null,
  replyToSourceMessageId: null,
  chainThreadId: null,
  replyChainCheckedAt: null,
  threadTitle: null,
  kind: "message",
  authorId: author?.id ?? null,
  authorSourceUserId: author?.sourceUserId ?? null,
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
  materializedAt: null,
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
  sourceFileId: "F01",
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
    sourceThreadId: `${YESTERDAY / 1000}.000100`,
    replyCount: 2,
    latestReplyAt: YESTERDAY + 20 * MINUTE_MS,
    reactions: [
      { name: "eyes", unicode: "👀", count: 3, sourceUserIds: ["UMAYA", "UOMAR"] },
      { name: "shipit", unicode: null, count: 1, sourceUserIds: ["UMAYA"] },
    ],
  },
});

export const STORY_REPLIES = [
  storyMessage({
    id: "reply-1",
    text: "Confirmed on my side. The warm-up job never ran.",
    createdAt: YESTERDAY + 4 * MINUTE_MS,
    channel: STORY_CHANNELS[1],
    overrides: { kind: "threadReply", sourceThreadId: STORY_THREAD_PARENT.sourceThreadId },
  }),
  storyMessage({
    id: "reply-2",
    text: "Rollback is out. Numbers are back to normal.",
    createdAt: YESTERDAY + 20 * MINUTE_MS,
    author: STORY_PEOPLE.omar,
    channel: STORY_CHANNELS[1],
    overrides: { kind: "threadReply", sourceThreadId: STORY_THREAD_PARENT.sourceThreadId },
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
      sourceThreadId: `${(STORY_NOW - 40 * MINUTE_MS) / 1000}.000100`,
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
          sourceFileId: "F02",
          position: 1,
          name: "rollback-notes.pdf",
          mimetype: "application/pdf",
          sizeBytes: 91_000,
        }),
      ],
    },
  }),
];

export const STORY_DISCORD_CHANNELS = [
  { sourceChannelId: "1180000000000000101", name: "general" },
  { sourceChannelId: "1180000000000000102", name: "help-forum" },
];

export const STORY_DISCORD_PEOPLE = {
  ada: { ...person("ada", "Ada"), username: "ada.builds" },
  bram: { ...person("bram", "Bram Okafor"), username: "bramo" },
};

interface DiscordStoryMessageOptions extends StoryMessageOptions {
  sourceMessageId: string;
}

const discordMessage = ({
  sourceMessageId,
  overrides = {},
  ...options
}: DiscordStoryMessageOptions) =>
  storyMessage({
    ...options,
    channel: options.channel ?? STORY_DISCORD_CHANNELS[0],
    overrides: { provider: "discord", importId: "import-discord", sourceMessageId, ...overrides },
  });

const BLOBWAVE_SVG = [
  '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64">',
  '<circle cx="28" cy="36" r="22" fill="#fbbf24"/>',
  '<circle cx="21" cy="32" r="3" fill="#1f2937"/><circle cx="35" cy="32" r="3" fill="#1f2937"/>',
  '<path d="M20 43q8 7 16 0" fill="none" stroke="#1f2937" stroke-width="3" stroke-linecap="round"/>',
  '<path d="M50 30l8-14M46 26l6-16" fill="none" stroke="#f59e0b" stroke-width="5" stroke-linecap="round"/>',
  "</svg>",
].join("");

export const STORY_DISCORD_SERVER_EMOJI: CustomEmojiRecord = {
  id: "emoji-blobwave",
  name: "blobwave",
  aliases: [],
  teamId: null,
  src: `data:image/svg+xml,${encodeURIComponent(BLOBWAVE_SVG)}`,
  srcset: undefined,
  animated: false,
  colourMap: {
    backgroundStyle: ["#fbbf24", "#fde68a"],
    textStyle: "#1f2937",
    borderStyleReacted: ["#f59e0b"],
    borderStyleUnreacted: ["#fde68a"],
  },
  meaning: null,
  caption: "A yellow blob waving hello",
  addedByMemberId: "member-story",
  createdAt: STORY_NOW,
  deletedAt: null,
};

const TWO_DAYS_AGO = STORY_NOW - 2 * DAY_MS;

const DISCORD_PATCH_NOTES = discordMessage({
  id: "discord-patch-notes",
  sourceMessageId: "1290000000000000001",
  text: "Patch notes for 0.9 are up. The overlay finally remembers where you left it.",
  createdAt: TWO_DAYS_AGO,
  author: STORY_DISCORD_PEOPLE.ada,
  overrides: {
    reactions: [
      { name: "🔥", unicode: "🔥", count: 4, sourceUserIds: [] },
      { name: "ShipIt", unicode: null, count: 2, sourceUserIds: [] },
      { name: "blobwave", unicode: null, count: 1, sourceUserIds: [] },
    ],
  },
});

const DISCORD_REPLY = discordMessage({
  id: "discord-reply",
  sourceMessageId: "1290000000000000002",
  text: "Does that include the export fix from last week?",
  createdAt: TWO_DAYS_AGO + 3 * MINUTE_MS,
  author: STORY_DISCORD_PEOPLE.bram,
  overrides: { replyToSourceMessageId: DISCORD_PATCH_NOTES.sourceMessageId },
});

export const STORY_DISCORD_FORUM_POST = discordMessage({
  id: "discord-forum-post",
  sourceMessageId: "1290000000000000003",
  text: "Since 0.9 the app closes right after the splash screen. Logs attached.",
  createdAt: YESTERDAY,
  author: STORY_DISCORD_PEOPLE.bram,
  channel: STORY_DISCORD_CHANNELS[1],
  overrides: {
    kind: "threadParent",
    sourceThreadId: "1290000000000000003",
    threadTitle: "Crash on startup after the 0.9 update",
    replyCount: 3,
    latestReplyAt: YESTERDAY + 45 * MINUTE_MS,
    postId: "post-forum",
  },
});

const DISCORD_FORUM_REQUEST = discordMessage({
  id: "discord-forum-request",
  sourceMessageId: "1290000000000000004",
  text: "Could the overlay follow the system theme? It is very bright at night.",
  createdAt: YESTERDAY + 2 * 60 * MINUTE_MS,
  author: STORY_DISCORD_PEOPLE.ada,
  channel: STORY_DISCORD_CHANNELS[1],
  overrides: {
    kind: "threadParent",
    sourceThreadId: "1290000000000000004",
    threadTitle: "Dark mode for the overlay",
  },
});

export const STORY_DISCORD_THREAD = discordMessage({
  id: "discord-thread",
  sourceMessageId: "1290000000000000005",
  text: "Thread for release day. Shout here if anything breaks.",
  createdAt: STORY_NOW - 50 * MINUTE_MS,
  author: STORY_DISCORD_PEOPLE.ada,
  overrides: {
    kind: "threadParent",
    sourceThreadId: "1290000000000000005",
    replyCount: 2,
    latestReplyAt: STORY_NOW - 20 * MINUTE_MS,
  },
});

export const STORY_DISCORD_MISSING_REPLY = discordMessage({
  id: "discord-missing-reply",
  sourceMessageId: "1290000000000000006",
  text: "Agreed, that was the one that broke uploads.",
  createdAt: STORY_NOW - 5 * MINUTE_MS,
  author: STORY_DISCORD_PEOPLE.bram,
  overrides: { replyToSourceMessageId: "1100000000000000999" },
});

export const STORY_DISCORD_FEED = [
  DISCORD_PATCH_NOTES,
  DISCORD_REPLY,
  STORY_DISCORD_FORUM_POST,
  DISCORD_FORUM_REQUEST,
  STORY_DISCORD_THREAD,
  STORY_DISCORD_MISSING_REPLY,
];

const DISCORD_THREAD_FIRST = discordMessage({
  id: "discord-thread-reply-1",
  sourceMessageId: "1290000000000000011",
  text: "Downloads look fine on my side.",
  createdAt: STORY_NOW - 40 * MINUTE_MS,
  author: STORY_DISCORD_PEOPLE.bram,
  overrides: { kind: "threadReply", sourceThreadId: STORY_DISCORD_THREAD.sourceThreadId },
});

export const STORY_DISCORD_REPLIES = [
  DISCORD_THREAD_FIRST,
  discordMessage({
    id: "discord-thread-reply-2",
    sourceMessageId: "1290000000000000012",
    text: "Same here, closing this out.",
    createdAt: STORY_NOW - 20 * MINUTE_MS,
    overrides: {
      kind: "threadReply",
      sourceThreadId: STORY_DISCORD_THREAD.sourceThreadId,
      replyToSourceMessageId: DISCORD_THREAD_FIRST.sourceMessageId,
    },
  }),
];
