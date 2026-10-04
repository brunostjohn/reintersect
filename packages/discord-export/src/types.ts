import type { ArchiveMessageFile, ConvertContext } from "@reintersect/chat-import";

export type DiscordMessageClass = "keep" | "bot" | "noise";

export type DiscordFileSkipReason = "tooLarge" | "notFound";

export interface DiscordAuthor {
  readonly id: string;
  readonly username: string;
  readonly displayName: string;
  readonly avatarUrl: string | null;
  readonly isBot: boolean;
}

export interface DiscordAttachment {
  readonly id: string;
  readonly filename: string;
  readonly contentType: string | null;
  readonly sizeBytes: number;
  readonly url: string | null;
  readonly localPath: string | null;
}

export interface DiscordReaction {
  readonly name: string;
  readonly emojiId: string | null;
  readonly animated: boolean;
  readonly count: number;
}

export interface DiscordMention {
  readonly id: string;
  readonly displayName: string;
}

export interface DiscordForward {
  readonly content: string;
  readonly attachments: ReadonlyArray<DiscordAttachment>;
}

export interface DiscordSticker {
  readonly id: string;
  readonly name: string;
}

export interface DiscordEmbed {
  readonly title: string | null;
  readonly description: string | null;
}

export interface DiscordPoll {
  readonly question: string;
  readonly answers: ReadonlyArray<string>;
}

export interface DiscordMessage {
  readonly id: string;
  readonly channelId: string;
  readonly type: number;
  readonly content: string;
  readonly author: DiscordAuthor;
  readonly isWebhook: boolean;
  readonly timestampMs: number;
  readonly editedTimestampMs: number | null;
  readonly pinned: boolean;
  readonly attachments: ReadonlyArray<DiscordAttachment>;
  readonly reactions: ReadonlyArray<DiscordReaction>;
  readonly mentions: ReadonlyArray<DiscordMention>;
  readonly mentionRoleIds: ReadonlyArray<string>;
  readonly referencedMessageId: string | null;
  readonly forwarded: ReadonlyArray<DiscordForward>;
  readonly stickers: ReadonlyArray<DiscordSticker>;
  readonly embeds: ReadonlyArray<DiscordEmbed>;
  readonly poll: DiscordPoll | null;
}

export interface DiscordConvertContext extends ConvertContext {
  readonly roles: ReadonlyMap<string, string>;
}

export interface DiscordDraftChannel {
  readonly sourceChannelId: string;
  readonly name: string;
}

export interface DiscordDraftThread {
  readonly id: string;
  readonly name: string;
  readonly starterMessageId: string | null;
}

export interface DiscordWindow {
  readonly startMs: number;
  readonly endMs: number;
}

export interface DiscordArchiveFile extends ArchiveMessageFile {
  readonly skipReason: DiscordFileSkipReason | null;
}
