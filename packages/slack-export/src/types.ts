import type { documentNode } from "@reintersect/tiptap/isomorphic";
import type { Effect, Option } from "effect";
import type { SLACK_HISTORY_WINDOW_DAYS } from "./constants.ts";
import type { ZipEntryReadError, ZipEntryTooLargeError } from "./errors.ts";

export type JSONContent = ReturnType<typeof documentNode>;

export type JSONMark = NonNullable<JSONContent["marks"]>[number];

export type SlackHistoryWindowDays = (typeof SLACK_HISTORY_WINDOW_DAYS)[number];

export type ArchiveMessageKind = "message" | "threadParent" | "threadReply" | "broadcast";

export type SlackFileSkipReason =
  | "tombstone"
  | "hiddenByLimit"
  | "external"
  | "tooLarge"
  | "quotaExceeded"
  | "notFound"
  | "forbidden";

export interface ZipEntryInfo {
  readonly name: string;
  readonly uncompressedSize: number;
  readonly compressedSize: number;
}

export interface ReadZipEntryOptions {
  readonly maxBytes: number;
}

export interface ZipArchive {
  readonly entries: ReadonlyArray<ZipEntryInfo>;
  readonly readEntry: (
    name: string,
    options: ReadZipEntryOptions,
  ) => Effect.Effect<Uint8Array, ZipEntryReadError | ZipEntryTooLargeError>;
}

export interface SnapshotChannel {
  readonly slackChannelId: string;
  readonly name: string;
  readonly topic: string;
  readonly purpose: string;
  readonly memberCount: number | null;
  readonly memberSlackIds: ReadonlyArray<string>;
  readonly isArchived: boolean;
  readonly isPrivate: boolean;
  readonly isGeneral: boolean;
  readonly createdAt: Date | null;
}

export interface ManifestChannel extends SnapshotChannel {
  readonly sharedWithTeamIds: ReadonlyArray<string>;
  readonly looksShared: boolean;
}

export interface SnapshotPerson {
  readonly slackUserId: string;
  readonly teamId: string | null;
  readonly displayName: string;
  readonly realName: string;
  readonly title: string;
  readonly email: string | null;
  readonly avatarUrl: string | null;
  readonly isBot: boolean;
  readonly isDeleted: boolean;
  readonly isGuest: boolean;
  readonly isAdmin: boolean;
  readonly tz: string | null;
}

export interface DayFile {
  readonly folder: string;
  readonly date: string;
  readonly entryName: string;
}

export interface SnapshotDirectMessage {
  readonly slackDmId: string;
  readonly memberSlackIds: readonly [string, string];
  readonly createdAt: Date | null;
}

export interface SlackIntegrationLog {
  readonly appId: string | null;
  readonly appType: string | null;
  readonly serviceId: string | null;
  readonly serviceType: string | null;
  readonly changeType: string;
  readonly date: Date | null;
  readonly userName: string | null;
}

export interface SlackAppToolkit {
  readonly slug: string;
  readonly name: string;
}

export interface SlackDetectedIntegration extends SlackAppToolkit {
  readonly source: "bot" | "log";
}

export interface ExportManifest {
  readonly channels: ReadonlyArray<ManifestChannel>;
  readonly people: ReadonlyArray<SnapshotPerson>;
  readonly slackTeamIds: ReadonlyArray<string>;
  readonly newestDate: Option.Option<string>;
  readonly dayFilesByFolder: ReadonlyMap<string, ReadonlyArray<DayFile>>;
  readonly directMessages: ReadonlyArray<SnapshotDirectMessage>;
  readonly groupDmCount: number;
  readonly huddleTranscriptCount: number;
  readonly integrationLogs: ReadonlyArray<SlackIntegrationLog>;
  readonly dmDayFilesById: ReadonlyMap<string, ReadonlyArray<DayFile>>;
}

export interface ImportWindow {
  readonly startMs: number;
  readonly endMs: number;
  readonly windowDays: SlackHistoryWindowDays;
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

export type SlackEmojiSkipReason = "invalidName" | "aliasOfStandard" | "aliasUnresolved";

export interface ResolvedSlackEmoji {
  readonly slackName: string;
  readonly name: string;
  readonly url: string;
}

export interface SkippedSlackEmoji {
  readonly slackName: string;
  readonly reason: SlackEmojiSkipReason;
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
  readonly slackUserIds: ReadonlyArray<string>;
}

export interface ArchiveFileRef {
  readonly slackFileId: string;
  readonly position: number;
  readonly name: string;
  readonly mimetype: string;
  readonly filetype: string | null;
  readonly sizeBytes: number;
  readonly mode: string | null;
  readonly isExternal: boolean;
  readonly urlPrivateDownload: string | null;
  readonly permalink: string | null;
}

export interface ArchiveMessageFile extends ArchiveFileRef {
  readonly messageId: string;
  readonly messageAt: Date;
}

export interface ArchiveMessageDraft {
  readonly id: string;
  readonly importId: string;
  readonly slackChannelId: string;
  readonly slackChannelName: string;
  readonly ts: string;
  readonly threadTs: string | null;
  readonly kind: ArchiveMessageKind;
  readonly authorSlackUserId: string | null;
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
  readonly slackUserId: string;
  readonly teamId: string | null;
  readonly displayName: string;
  readonly realName: string;
  readonly avatarUrl: string | null;
  readonly isBot: boolean;
}

export interface DayFileChannel {
  readonly slackChannelId: string;
  readonly name: string;
  readonly pinnedMessageTs?: ReadonlyArray<string>;
}

export interface PreparedDayFile {
  readonly drafts: ReadonlyArray<ArchiveMessageDraft>;
  readonly files: ReadonlyArray<ArchiveMessageFile>;
  readonly unknownAuthors: ReadonlyArray<UnknownAuthor>;
}
