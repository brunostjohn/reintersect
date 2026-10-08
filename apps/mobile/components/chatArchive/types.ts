import type { QueryResultType } from "@reintersect/database/zero";
import type { queries } from "@reintersect/zero";

export type ArchiveMessage = QueryResultType<typeof queries.chatArchive.feed>[number];

export type ArchiveFile = ArchiveMessage["files"][number];

export type ArchiveChannel = QueryResultType<typeof queries.chatArchive.circleChannels>[number];

export type ChatArchiveProvider = ArchiveMessage["provider"];

export type ChatArchiveOpenSource = "circle_entry" | "post_marker" | "search";

export interface ArchiveNeighbourOptions {
  message: ArchiveMessage;
  previous: ArchiveMessage | undefined;
}

export interface ArchiveMessageSource {
  readonly sourceChannelId: string;
  readonly sourceMessageId: string;
}

export interface ArchiveMessageIdOptions extends ArchiveMessageSource {
  readonly importId: string;
}
