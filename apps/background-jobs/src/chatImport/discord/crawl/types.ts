import type { ImportWindow } from "@reintersect/chat-import";
import type { Prisma } from "@reintersect/database";
import type { DiscordConvertContext } from "@reintersect/discord-export";
import type { Effect } from "effect";
import type { AddJobError, GetQueueError } from "#exports/errors/index";

export type DiscordChannelKind = Prisma.ChatImportChannelModel["kind"];

export type DiscordCrawlPhase = "messages" | "threads";

export interface DiscordCrawlCursor {
  readonly importId: string;
  readonly channelId: string;
  readonly phase: DiscordCrawlPhase;
  readonly before?: string;
  readonly threadCursor?: string;
  readonly restartKey?: string;
}

export interface ScheduleDiscordHistoryOptions {
  readonly importId: string;
  readonly restartKey?: string;
  readonly delayMs?: number;
}

export interface ScheduleDiscordCrawlChannelOptions extends DiscordCrawlCursor {
  readonly delayMs?: number;
}

export interface ScheduleDiscordLeaveOptions {
  readonly importId: string;
  readonly restartKey?: string;
}

type ScheduleResult = Effect.Effect<void, AddJobError | GetQueueError>;

export interface DiscordImportSchedulingService {
  readonly discordHistory: (options: ScheduleDiscordHistoryOptions) => ScheduleResult;
  readonly discordCrawlChannel: (options: ScheduleDiscordCrawlChannelOptions) => ScheduleResult;
  readonly discordLeave: (options: ScheduleDiscordLeaveOptions) => ScheduleResult;
}

export type DiscordImportScheduledCall =
  | ({ readonly job: "discordHistory" } & ScheduleDiscordHistoryOptions)
  | ({ readonly job: "discordCrawlChannel" } & ScheduleDiscordCrawlChannelOptions)
  | ({ readonly job: "discordLeave" } & ScheduleDiscordLeaveOptions);

export interface PlacedDiscordChannel {
  readonly sourceChannelId: string;
  readonly name: string;
  readonly kind: DiscordChannelKind;
  readonly isPrivate: boolean;
  readonly teamId: string;
  readonly pinnedMessageIds: ReadonlyArray<string>;
  readonly fold: boolean;
  readonly crawled: boolean;
}

export interface DiscordCrawlContext {
  readonly importId: string;
  readonly organizationId: string;
  readonly guildId: string;
  readonly cdnBaseUrl: string;
  readonly window: ImportWindow;
  readonly channels: ReadonlyArray<PlacedDiscordChannel>;
  readonly convert: DiscordConvertContext;
  readonly authorIds: ReadonlyMap<string, string>;
}
