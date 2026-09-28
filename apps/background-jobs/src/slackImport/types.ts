import type { Prisma } from "@reintersect/database";
import type { Effect } from "effect";
import type { AddJobError, GetQueueError } from "#exports/errors/index";

export type SlackImportRow = Prisma.SlackImportModel;

export type SlackImportTrack = "snapshot" | "proposal" | "extras" | "messages" | "files";

export type SlackImportTrackStatus = SlackImportRow["snapshotStatus"];

export type SlackImportStage = NonNullable<SlackImportRow["failedStage"]>;

export type SlackImportFailureCode = NonNullable<SlackImportRow["failureCode"]>;

export type SlackImportChannelRow = Prisma.SlackImportChannelModel;

export type SlackImportPersonRow = Prisma.SlackImportPersonModel;

export type SlackImportInviteDecision = SlackImportPersonRow["inviteDecision"];

export type SlackImportInviteStatus = SlackImportPersonRow["inviteStatus"];

export type SlackImportFinalizeReason = "completed" | "cancelled" | "idle";

export interface SlackImportSubject {
  readonly id: string;
  readonly organizationId: string;
  readonly createdByMemberId: string | null;
}

export interface ScheduleSlackProposalOptions {
  readonly importId: string;
  readonly request: number;
}

export interface ScheduleSlackMessagesOptions {
  readonly delayMs?: number;
}

export interface ScheduleSlackFilesOptions {
  readonly importId: string;
  readonly seq: number;
  readonly delayMs: number;
}

export interface ScheduleSlackPromotionOptions {
  readonly importId: string;
  readonly teamId: string;
  readonly afterCreatedAt?: string;
  readonly afterId?: string;
  readonly restartKey?: string;
}

export interface ScheduleSlackFoldOptions {
  readonly importId: string;
  readonly channelId: string;
}

export interface ScheduleImportedPostSummaryOptions {
  readonly postId: string;
  readonly userId: string;
}

export interface ScheduleSlackFinalizeOptions {
  readonly importId: string;
  readonly reason: SlackImportFinalizeReason;
  readonly restartKey?: string;
}

export interface ScheduleSlackMaterializeDmsOptions {
  readonly importId: string;
  readonly slackUserId?: string;
}

export interface ScheduleSlackArchiveIndexOptions {
  readonly importId: string;
  readonly afterCreatedAt?: string;
  readonly afterId?: string;
}

type ScheduleResult = Effect.Effect<void, AddJobError | GetQueueError>;

export interface SlackImportSchedulingService {
  readonly proposal: (options: ScheduleSlackProposalOptions) => ScheduleResult;
  readonly extras: (importId: string) => ScheduleResult;
  readonly messages: (partId: string, options?: ScheduleSlackMessagesOptions) => ScheduleResult;
  readonly files: (options: ScheduleSlackFilesOptions) => ScheduleResult;
  readonly promote: (options: ScheduleSlackPromotionOptions) => ScheduleResult;
  readonly fold: (options: ScheduleSlackFoldOptions) => ScheduleResult;
  readonly finalize: (options: ScheduleSlackFinalizeOptions) => ScheduleResult;
  readonly indexConversations: (postIds: ReadonlyArray<string>) => ScheduleResult;
  readonly summarizePost: (options: ScheduleImportedPostSummaryOptions) => ScheduleResult;
  readonly recomputeTopCommenters: (postId: string) => ScheduleResult;
  readonly avatars: (importId: string) => ScheduleResult;
  readonly materializeDms: (options: ScheduleSlackMaterializeDmsOptions) => ScheduleResult;
  readonly scopeEmoji: (importId: string) => ScheduleResult;
  readonly indexArchive: (options: ScheduleSlackArchiveIndexOptions) => ScheduleResult;
}

export type SlackImportScheduledCall =
  | ({ readonly job: "proposal" } & ScheduleSlackProposalOptions)
  | { readonly job: "extras"; readonly importId: string }
  | ({ readonly job: "messages"; readonly partId: string } & ScheduleSlackMessagesOptions)
  | ({ readonly job: "files" } & ScheduleSlackFilesOptions)
  | ({ readonly job: "promote" } & ScheduleSlackPromotionOptions)
  | ({ readonly job: "fold" } & ScheduleSlackFoldOptions)
  | ({ readonly job: "finalize" } & ScheduleSlackFinalizeOptions)
  | { readonly job: "indexConversations"; readonly postIds: ReadonlyArray<string> }
  | ({ readonly job: "summarizePost" } & ScheduleImportedPostSummaryOptions)
  | { readonly job: "recomputeTopCommenters"; readonly postId: string }
  | { readonly job: "avatars"; readonly importId: string }
  | ({ readonly job: "materializeDms" } & ScheduleSlackMaterializeDmsOptions)
  | { readonly job: "scopeEmoji"; readonly importId: string }
  | ({ readonly job: "indexArchive" } & ScheduleSlackArchiveIndexOptions);

export interface SlackCircleProposalResult {
  readonly source: "model" | "empty";
  readonly model: string | null;
  readonly costUsd: number | null;
}

export type SlackEmojiSkipReason =
  | "invalidName"
  | "aliasOfStandard"
  | "aliasUnresolved"
  | "standard"
  | "exists"
  | "notFound"
  | "tooLarge"
  | "unsupported"
  | "decode"
  | "unavailable";

export type SlackEmojiOutcome = "imported" | SlackEmojiSkipReason;

export interface SlackEmojiEntry {
  readonly slackName: string;
  readonly name: string;
  readonly url: string;
}

export interface TitleVoiceReply {
  readonly from: string;
  readonly byAuthor: boolean;
  readonly text: string;
}

export interface TitleVoiceInput {
  readonly authorName: string;
  readonly channelName: string;
  readonly firstMessage: string;
  readonly replies: ReadonlyArray<TitleVoiceReply>;
  readonly voiceSample: ReadonlyArray<string>;
}

export type TitleViolation =
  | "empty"
  | "dash"
  | "aiWord"
  | "titleCase"
  | "casing"
  | "trailingPeriod"
  | "quotes"
  | "emoji"
  | "colon"
  | "contrast";

export interface TitleCorrection {
  readonly previousTitle: string;
  readonly violations: ReadonlyArray<TitleViolation>;
}
