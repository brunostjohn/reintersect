import type { documentNode } from "@reintersect/tiptap/isomorphic";
import type { Option } from "effect";
import type { CHAT_IMPORT_HISTORY_WINDOW_DAYS } from "./constants.ts";

export type JSONContent = ReturnType<typeof documentNode>;

export type JSONMark = NonNullable<JSONContent["marks"]>[number];

export type ChatImportProviderLabel = "Slack" | "Discord";

export type ChatImportHistoryWindowDays = (typeof CHAT_IMPORT_HISTORY_WINDOW_DAYS)[number];

export type ChatImportChannelKind =
  | "text"
  | "announcement"
  | "forum"
  | "media"
  | "voice"
  | "stage"
  | "privateThread";

export type ArchiveMessageKind = "message" | "threadParent" | "threadReply" | "broadcast";

export interface ImportWindow {
  readonly startMs: number;
  readonly endMs: number;
  readonly windowDays: ChatImportHistoryWindowDays;
}

export interface SnapshotChannel {
  readonly sourceChannelId: string;
  readonly name: string;
  readonly topic: string;
  readonly purpose: string;
  readonly memberCount: number | null;
  readonly memberSourceIds: ReadonlyArray<string>;
  readonly isArchived: boolean;
  readonly isPrivate: boolean;
  readonly isGeneral: boolean;
  readonly createdAt: Date | null;
  readonly kind: ChatImportChannelKind;
  readonly categoryName: string | null;
  readonly sourceParentId: string | null;
  readonly postingRestricted?: boolean | null;
}

export interface SnapshotPerson {
  readonly sourceUserId: string;
  readonly teamId: string | null;
  readonly displayName: string;
  readonly realName: string;
  readonly username: string | null;
  readonly title: string;
  readonly email: string | null;
  readonly avatarUrl: string | null;
  readonly isBot: boolean;
  readonly isDeleted: boolean;
  readonly isGuest: boolean;
  readonly isAdmin: boolean;
  readonly tz: string | null;
}

export interface ConvertPerson {
  readonly memberId?: string;
  readonly displayName: string;
}

export interface ConvertChannel {
  readonly teamId?: string;
  readonly name: string;
  readonly emoji?: string;
}

export interface ConvertCustomEmoji {
  readonly id: string;
  readonly name: string;
}

export interface ConvertContext {
  readonly people: ReadonlyMap<string, ConvertPerson>;
  readonly channels: ReadonlyMap<string, ConvertChannel>;
  readonly customEmoji?: ReadonlyMap<string, ConvertCustomEmoji>;
}

export interface ConvertedMessage {
  readonly content: Option.Option<JSONContent>;
  readonly plainText: string;
}

export interface ArchiveReaction {
  readonly name: string;
  readonly unicode: string | null;
  readonly count: number;
  readonly sourceUserIds: ReadonlyArray<string>;
}

export interface ArchiveFileRef {
  readonly sourceFileId: string;
  readonly position: number;
  readonly name: string;
  readonly mimetype: string;
  readonly filetype: string | null;
  readonly sizeBytes: number;
  readonly mode: string | null;
  readonly isExternal: boolean;
  readonly downloadUrl: string | null;
  readonly permalink: string | null;
}

export interface ArchiveMessageFile extends ArchiveFileRef {
  readonly messageId: string;
  readonly messageAt: Date;
}

export interface ArchiveMessageDraft {
  readonly id: string;
  readonly importId: string;
  readonly sourceChannelId: string;
  readonly sourceChannelName: string;
  readonly sourceMessageId: string;
  readonly sourceThreadId: string | null;
  readonly replyToSourceMessageId: string | null;
  readonly threadTitle: string | null;
  readonly kind: ArchiveMessageKind;
  readonly authorSourceUserId: string | null;
  readonly content: JSONContent | null;
  readonly plainText: string;
  readonly reactions: ReadonlyArray<ArchiveReaction>;
  readonly replyCount: number;
  readonly latestReplyAt: Date | null;
  readonly editedAt: Date | null;
  readonly pinned: boolean;
  readonly outsideWindow: boolean;
  readonly createdAt: Date;
}

export interface UnknownAuthor {
  readonly sourceUserId: string;
  readonly teamId: string | null;
  readonly displayName: string;
  readonly username: string | null;
  readonly realName: string;
  readonly avatarUrl: string | null;
  readonly isBot: boolean;
}
