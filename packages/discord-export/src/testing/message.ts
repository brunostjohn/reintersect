import type { DiscordMessage } from "#types";

export const buildDiscordMessage = (overrides: Partial<DiscordMessage> = {}): DiscordMessage => ({
  id: "1300000000000000001",
  channelId: "1200000000000000001",
  type: 0,
  content: "",
  author: {
    id: "1100000000000000001",
    username: "ada",
    displayName: "Ada",
    avatarUrl: null,
    isBot: false,
  },
  isWebhook: false,
  timestampMs: Date.parse("2026-09-01T12:00:00Z"),
  editedTimestampMs: null,
  pinned: false,
  attachments: [],
  reactions: [],
  mentions: [],
  mentionRoleIds: [],
  referencedMessageId: null,
  forwarded: [],
  stickers: [],
  embeds: [],
  poll: null,
  ...overrides,
});
