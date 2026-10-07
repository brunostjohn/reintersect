import type { SnapshotChannel, SnapshotPerson } from "@reintersect/chat-import";
import type { ZipEntryReadError } from "@reintersect/chat-import/zip";
import type { Effect, Option } from "effect";
import type { DiscordDraftThread, DiscordMessage } from "#types";
import type { DceExport, DceMessage } from "./schema.ts";

export interface DceExportFile {
  readonly entryName: string;
  readonly guild: DceExport["guild"];
  readonly channel: DceExport["channel"];
  readonly exportedAt: string | null;
  readonly messages: ReadonlyArray<DceMessage>;
  readonly invalidCount: number;
}

export interface DceLooseFile {
  readonly name: string;
  readonly sizeBytes: number;
  readonly read: Effect.Effect<Uint8Array, ZipEntryReadError>;
}

export interface DceAssetLocation {
  readonly url: string | null;
  readonly localPath: string | null;
}

export interface DceThread {
  readonly id: string;
  readonly name: string;
  readonly parentId: string;
  readonly isPrivate: boolean;
}

export interface DceChannelInfo {
  readonly snapshot: SnapshotChannel;
  readonly thread: DceThread | null;
}

export interface DceGuild {
  readonly id: string;
  readonly name: string;
  readonly iconUrl: string | null;
}

export interface DceRole {
  readonly id: string;
  readonly name: string;
}

export interface DceCustomEmoji {
  readonly id: string;
  readonly name: string;
  readonly animated: boolean;
  readonly imageUrl: string | null;
}

export interface DceFileSummary {
  readonly entryName: string;
  readonly guild: DceGuild;
  readonly info: Option.Option<DceChannelInfo>;
  readonly messageCount: number;
  readonly invalidCount: number;
  readonly newestMessageMs: number | null;
  readonly humanAuthorIds: ReadonlyArray<string>;
  readonly people: ReadonlyArray<SnapshotPerson>;
  readonly roles: ReadonlyArray<DceRole>;
  readonly customEmoji: ReadonlyArray<DceCustomEmoji>;
}

export interface DcePlacedSummary {
  readonly summary: DceFileSummary;
  readonly info: DceChannelInfo;
}

export interface DceArchiveThread extends DceThread {
  readonly entryNames: ReadonlyArray<string>;
  readonly messageCount: number;
  readonly newestMessageMs: number | null;
  readonly humanAuthorIds: ReadonlyArray<string>;
}

export interface DceArchiveChannel {
  readonly snapshot: SnapshotChannel;
  readonly entryNames: ReadonlyArray<string>;
  readonly threads: ReadonlyArray<DceArchiveThread>;
  readonly messageCount: number;
  readonly newestMessageMs: number | null;
}

export type DceSkipReason = "notAnExport" | "directMessages" | "otherServer" | "unsupportedChannel";

export interface DceSkippedEntry {
  readonly entryName: string;
  readonly reason: DceSkipReason;
}

export interface DceArchive {
  readonly guild: DceGuild;
  readonly channels: ReadonlyArray<DceArchiveChannel>;
  readonly people: ReadonlyArray<SnapshotPerson>;
  readonly roles: ReadonlyArray<DceRole>;
  readonly customEmoji: ReadonlyArray<DceCustomEmoji>;
  readonly messageCount: number;
  readonly invalidCount: number;
  readonly newestMessageMs: number | null;
  readonly skippedEntries: ReadonlyArray<DceSkippedEntry>;
}

export interface DceThreadMessages {
  readonly thread: DiscordDraftThread;
  readonly messages: ReadonlyArray<DiscordMessage>;
}

export interface DceChannelMessages {
  readonly messages: ReadonlyArray<DiscordMessage>;
  readonly threads: ReadonlyArray<DceThreadMessages>;
  readonly invalidCount: number;
}
