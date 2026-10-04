import type {
  ArchiveMessageDraft,
  ArchiveMessageFile,
  SnapshotChannel,
  SnapshotPerson,
  UnknownAuthor,
} from "@reintersect/chat-import";
import type { Option } from "effect";

export type SlackFileSkipReason =
  | "tombstone"
  | "hiddenByLimit"
  | "external"
  | "tooLarge"
  | "quotaExceeded"
  | "notFound"
  | "forbidden";

export interface ManifestChannel extends SnapshotChannel {
  readonly sharedWithTeamIds: ReadonlyArray<string>;
  readonly looksShared: boolean;
}

export interface DayFile {
  readonly folder: string;
  readonly date: string;
  readonly entryName: string;
}

export interface SnapshotDirectMessage {
  readonly sourceDmId: string;
  readonly memberSourceIds: readonly [string, string];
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
  readonly sourceWorkspaceIds: ReadonlyArray<string>;
  readonly newestDate: Option.Option<string>;
  readonly dayFilesByFolder: ReadonlyMap<string, ReadonlyArray<DayFile>>;
  readonly directMessages: ReadonlyArray<SnapshotDirectMessage>;
  readonly groupDmCount: number;
  readonly huddleTranscriptCount: number;
  readonly integrationLogs: ReadonlyArray<SlackIntegrationLog>;
  readonly dmDayFilesById: ReadonlyMap<string, ReadonlyArray<DayFile>>;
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

export interface DayFileChannel {
  readonly sourceChannelId: string;
  readonly name: string;
  readonly pinnedMessageIds?: ReadonlyArray<string>;
}

export interface PreparedDayFile {
  readonly drafts: ReadonlyArray<ArchiveMessageDraft>;
  readonly files: ReadonlyArray<ArchiveMessageFile>;
  readonly unknownAuthors: ReadonlyArray<UnknownAuthor>;
}
