// i18n-ignore-file: story fixture content stands in for user-authored messages and names
import type {
  ViewAuthor,
  ViewChatAnchor,
  ViewChatCall,
  ViewChatConversation,
  ViewChatMessage,
  ViewChatRow,
  ViewConversation,
  ViewerChatRowView,
  ViewFileResource,
  ViewResources,
} from "./types";
import { Array } from "effect";
import { ENDED_CALL } from "./viewerCallFixtures";
import { chatConversationView, chatMessageView } from "./viewerChat";
import { EMPTY_VIEWER_RESOURCES } from "./viewerResources";
import { AARON, DECISION, MARA, storyReaction } from "./viewerStoryFixtures";

const MINUTE_MS = 60_000;

const STORY_PATH = "/connect/conn_story/key_story";

export const REINTERSECT: ViewAuthor = {
  id: "reintersect",
  name: "Reintersect",
  avatarUrl: null,
  kind: "agent",
  workspaceName: null,
  peerKind: null,
};

export const DEPLOYBOT: ViewAuthor = {
  id: "actor_deploybot",
  name: "Deploybot",
  avatarUrl: null,
  kind: "app",
  workspaceName: null,
  peerKind: null,
};

const swatch = (fill: string) =>
  `data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 4 3'%3E%3Crect width='4' height='3' fill='%23${fill}'/%3E%3C/svg%3E`;

const photo = (name: string, fill: string): ViewFileResource => ({
  kind: "image",
  name,
  mimeType: "image/png",
  size: 182_004,
  width: 1200,
  height: 900,
  url: swatch(fill),
});

export const CHAT_PHOTO_IDS = [
  "chat_photo_1",
  "chat_photo_2",
  "chat_photo_3",
  "chat_photo_4",
  "chat_photo_5",
  "chat_photo_6",
];

export const CHAT_RESOURCES: ViewResources = {
  ...EMPTY_VIEWER_RESOURCES,
  files: {
    chat_photo_1: photo("lag-graph.png", "8b5cf6"),
    chat_photo_2: photo("replica-trace.png", "22c55e"),
    chat_photo_3: photo("sweep-timeline.png", "f59e0b"),
    chat_photo_4: photo("region-one.png", "0ea5e9"),
    chat_photo_5: photo("region-two.png", "ef4444"),
    chat_photo_6: photo("staging.png", "14b8a6"),
    chat_file_report: {
      kind: "file",
      name: "incident-report.pdf",
      mimeType: "application/pdf",
      size: 48_213,
      url: "/connect/asset/conn_story/asset-key/chat_file_report",
    },
  },
  calls: { [ENDED_CALL.id]: ENDED_CALL },
};

const text = (...paragraphs: ReadonlyArray<string>) => ({
  type: "doc",
  content: Array.map(paragraphs, (paragraph) => ({
    type: "paragraph",
    content: [{ type: "text", text: paragraph }],
  })),
});

export const GIF_CONTENT: ViewChatMessage["content"] = {
  type: "doc",
  content: [
    { type: "image", attrs: { src: swatch("ec4899"), alt: "GIF", width: 480, height: 270 } },
  ],
};

export const STALL_TOPIC: ViewChatConversation = {
  id: "post_stall",
  title: "Cache stalls after the TTL sweep",
  viewerPath: `${STORY_PATH}/c/post_stall`,
};

export const UPGRADE_TOPIC: ViewChatConversation = {
  id: "post_upgrade",
  title: "Upgrade window for the 0.25 replicator",
  viewerPath: `${STORY_PATH}/c/post_upgrade`,
};

const messagePath = (messageId: string) => `${STORY_PATH}?message=${messageId}#chat-${messageId}`;

interface StoryChatMessageOptions extends Partial<Omit<ViewChatMessage, "kind" | "content">> {
  readonly messageId: string;
  readonly author: ViewAuthor;
  readonly createdAt: string;
  readonly body?: string;
  readonly content?: ViewChatMessage["content"];
}

export const storyChatMessage = ({
  messageId,
  body = "",
  content,
  ...message
}: StoryChatMessageOptions): ViewChatMessage => ({
  kind: "message",
  id: `entry_${messageId}`,
  messageId,
  viewerPath: messagePath(messageId),
  content: content ?? text(body),
  gif: false,
  editedAt: null,
  replyTo: null,
  conversation: null,
  reactions: [],
  fileIds: [],
  ...message,
});

export const OPENING_TEXT = "Morning. The TTL sweep stalled the cache again overnight.";

export const OPENING_MESSAGE = storyChatMessage({
  messageId: "message_opening",
  author: AARON,
  createdAt: "2026-09-26T09:12:00.000Z",
  body: OPENING_TEXT,
  conversation: STALL_TOPIC,
});

export const PHOTOS_MESSAGE = storyChatMessage({
  messageId: "message_photos",
  author: AARON,
  createdAt: "2026-09-26T09:13:00.000Z",
  body: "Attaching what we captured.",
  conversation: STALL_TOPIC,
  fileIds: Array.take(CHAT_PHOTO_IDS, 3),
});

export const REPLY_MESSAGE = storyChatMessage({
  messageId: "message_reply",
  author: MARA,
  createdAt: "2026-09-26T09:20:00.000Z",
  body: "Same on our replica when the sweep overlaps. Report attached.",
  conversation: STALL_TOPIC,
  fileIds: ["chat_file_report"],
  reactions: [storyReaction("👍", 2)],
  replyTo: {
    kind: "message",
    messageId: OPENING_MESSAGE.messageId,
    viewerPath: OPENING_MESSAGE.viewerPath,
    author: AARON,
    snippet: OPENING_TEXT,
    attachmentCount: 0,
  },
});

export const UPGRADE_ANCHOR: ViewChatAnchor = {
  kind: "conversation",
  id: "entry_anchor_upgrade",
  createdAt: "2026-09-26T08:40:00.000Z",
  conversation: UPGRADE_TOPIC,
  author: MARA,
  excerpt: "We'd like to move the replicator upgrade to Thursday night. Does that work for you?",
  replyCount: 4,
  lastActivityAt: "2026-09-26T16:05:00.000Z",
};

export const CALL_ROW: ViewChatCall = {
  kind: "call",
  id: "entry_call",
  createdAt: "2026-09-26T15:00:00.000Z",
  callId: ENDED_CALL.id,
  conversation: null,
};

export const UPGRADE_MESSAGE = storyChatMessage({
  messageId: "message_upgrade",
  author: AARON,
  createdAt: "2026-09-27T14:02:00.000Z",
  body: "Thursday night works for the upgrade.",
  conversation: UPGRADE_TOPIC,
});

export const AGENT_MESSAGE = storyChatMessage({
  messageId: "message_agent",
  author: REINTERSECT,
  createdAt: "2026-09-27T14:03:00.000Z",
  body: "Sounds agreed: the replicator upgrade runs Thursday night.",
  conversation: UPGRADE_TOPIC,
});

export const EDITED_MESSAGE = storyChatMessage({
  messageId: "message_edited",
  author: MARA,
  createdAt: "2026-09-27T14:10:00.000Z",
  editedAt: "2026-09-27T14:12:00.000Z",
  body: "We'll enable the flag on staging first.",
});

export const APP_MESSAGE = storyChatMessage({
  messageId: "message_app",
  author: DEPLOYBOT,
  createdAt: "2026-09-27T14:30:00.000Z",
  body: "Deployed 0.25.1 to staging.",
});

export const ORPHAN_REPLY_MESSAGE = storyChatMessage({
  messageId: "message_orphan",
  author: AARON,
  createdAt: "2026-09-27T14:45:00.000Z",
  body: "Following up on that one from last week.",
  replyTo: { kind: "unavailable" },
});

export const GIF_MESSAGE = storyChatMessage({
  messageId: "message_gif",
  author: MARA,
  createdAt: "2026-09-27T14:50:00.000Z",
  content: GIF_CONTENT,
  gif: true,
});

export const CHAT_ROWS: ReadonlyArray<ViewChatRow> = [
  UPGRADE_ANCHOR,
  OPENING_MESSAGE,
  PHOTOS_MESSAGE,
  REPLY_MESSAGE,
  CALL_ROW,
  UPGRADE_MESSAGE,
  AGENT_MESSAGE,
  EDITED_MESSAGE,
  APP_MESSAGE,
  ORPHAN_REPLY_MESSAGE,
  GIF_MESSAGE,
];

const MANY_START_MS = Date.parse("2026-09-20T08:00:00.000Z");

const MANY_LINES = [
  "The sweep kicked in at 02:14 and the replica fell behind within a minute.",
  "Restarting the cache cleared it, but it came back the next night.",
  "Pinning the TTL to 30 minutes stopped it for now.",
  "Rolling the flag out to one region first sounds right.",
  "Staging looks clean after the patch.",
  "No stalls overnight in region one.",
];

export const MANY_CHAT_ROWS: ReadonlyArray<ViewChatRow> = Array.makeBy(140, (index) =>
  storyChatMessage({
    messageId: `message_many_${index}`,
    author: index % 3 === 0 ? MARA : AARON,
    createdAt: new Date(MANY_START_MS + index * 47 * MINUTE_MS).toISOString(),
    body: `${Array.unsafeGet(MANY_LINES, index % MANY_LINES.length)} (${index + 1})`,
  }),
);

export const MANY_CHAT_TARGET = "message_many_70";

export const CHAT_CONVERSATION: ViewConversation = {
  id: STALL_TOPIC.id,
  title: STALL_TOPIC.title,
  author: AARON,
  createdAt: OPENING_MESSAGE.createdAt,
  editedAt: null,
  lastActivityAt: REPLY_MESSAGE.createdAt,
  replyCount: 3,
  decision: null,
  reactions: [],
  participants: [AARON, MARA],
  content: text(),
  fileIds: [],
  callIds: [],
  resources: EMPTY_VIEWER_RESOURCES,
  fromChat: true,
};

export const DECIDED_CHAT_CONVERSATION: ViewConversation = {
  ...CHAT_CONVERSATION,
  decision: DECISION,
};

export const CONVERSATION_CHAT_ROWS: ReadonlyArray<ViewChatRow> = [
  OPENING_MESSAGE,
  PHOTOS_MESSAGE,
  REPLY_MESSAGE,
];

export const chatRowView = (row: ViewChatMessage): ViewerChatRowView => ({
  kind: "message",
  key: row.id,
  at: row.createdAt,
  message: chatMessageView(row),
  conversation: row.conversation === null ? null : chatConversationView(row.conversation),
});

export const FROZEN_ROWS: ReadonlyArray<ViewerChatRowView> = [
  chatRowView(OPENING_MESSAGE),
  chatRowView(PHOTOS_MESSAGE),
  chatRowView(REPLY_MESSAGE),
  { kind: "other", key: "frozen_call", at: CALL_ROW.createdAt, conversationId: null },
  chatRowView(UPGRADE_MESSAGE),
  chatRowView(AGENT_MESSAGE),
  chatRowView(EDITED_MESSAGE),
];
