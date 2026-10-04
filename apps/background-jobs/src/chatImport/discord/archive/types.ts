import type { ImportWindow } from "@reintersect/chat-import";
import type { ZipArchive } from "@reintersect/chat-import/zip";
import type {
  DceArchive,
  DiscordConvertContext,
  DiscordDraftThread,
  DiscordMessage,
} from "@reintersect/discord-export";
import type { HashSet } from "effect";

export interface DiscordExportPartSource {
  readonly id: string;
  readonly objectKey: string;
  readonly fileName: string;
}

export interface OpenedExportPart {
  readonly partId: string;
  readonly archive: ZipArchive;
}

export interface InspectedExportPart {
  readonly opened: OpenedExportPart;
  readonly archive: ZipArchive;
  readonly scan: DceArchive;
}

export type ArchiveAssets = HashSet.HashSet<string>;

export interface ArchiveImportContext {
  readonly importId: string;
  readonly organizationId: string;
  readonly archive: ZipArchive;
  readonly assets: ArchiveAssets;
  readonly convert: DiscordConvertContext;
  readonly authorIds: ReadonlyMap<string, string>;
  readonly window: ImportWindow;
}

export interface ArchiveMessageUnit {
  readonly thread: DiscordDraftThread | null;
  readonly messages: ReadonlyArray<DiscordMessage>;
}
