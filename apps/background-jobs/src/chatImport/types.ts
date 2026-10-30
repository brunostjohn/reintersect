import type { Prisma } from "@reintersect/database";
import type { Effect } from "effect";
import type { AddJobError, GetQueueError } from "#exports/errors/index";

export type ChatImportRow = Prisma.ChatImportModel;

export type ChatImportProvider = ChatImportRow["provider"];

export type ChatImportTrack =
  | "snapshot"
  | "proposal"
  | "circles"
  | "probe"
  | "extras"
  | "messages"
  | "files";

export type ChatImportTrackStatus = ChatImportRow["snapshotStatus"];

export type ChatImportStage = NonNullable<ChatImportRow["failedStage"]>;

export type ChatImportFailureCode = NonNullable<ChatImportRow["failureCode"]>;

export type ChatImportChannelRow = Prisma.ChatImportChannelModel;

export type ChatImportPersonRow = Prisma.ChatImportPersonModel;

export type ChatImportInviteDecision = ChatImportPersonRow["inviteDecision"];

export type ChatImportInviteStatus = ChatImportPersonRow["inviteStatus"];

export type ChatImportFinalizeReason = "completed" | "cancelled" | "idle";

export interface ChatImportSubject {
  readonly id: string;
  readonly organizationId: string;
  readonly createdByMemberId: string | null;
}

export interface ScheduleImportProposalOptions {
  readonly importId: string;
  readonly request: number;
}

export interface ScheduleImportMessagesOptions {
  readonly delayMs?: number;
  readonly restartKey?: string;
}

export interface ScheduleImportFilesOptions {
  readonly importId: string;
  readonly seq: number;
  readonly delayMs: number;
}

export interface ScheduleImportPromotionOptions {
  readonly importId: string;
  readonly teamId: string;
  readonly afterCreatedAt?: string;
  readonly afterId?: string;
  readonly restartKey?: string;
  readonly phase?: "messages" | "threads";
  readonly threadChannelId?: string;
  readonly threadId?: string;
}

export interface ScheduleImportStructureOptions {
  readonly importId: string;
  readonly step: number;
  readonly delayMs?: number;
  readonly restartKey?: string;
}

export interface ScheduleImportBindReferencesOptions {
  readonly importId: string;
  readonly source: "circle" | "dm";
  readonly cursor?: string;
}

export interface ScheduleImportHistoryPromisesOptions {
  readonly importId: string;
  readonly cursor?: string;
}

export interface ScheduleImportFoldOptions {
  readonly importId: string;
  readonly channelId: string;
}

export interface ScheduleImportedPostSummaryOptions {
  readonly postId: string;
  readonly userId: string;
}

export interface ScheduleImportFinalizeOptions {
  readonly importId: string;
  readonly reason: ChatImportFinalizeReason;
  readonly restartKey?: string;
}

export interface ScheduleSlackMaterializeDmsOptions {
  readonly importId: string;
  readonly sourceUserId?: string;
}

export interface ScheduleChatArchiveIndexOptions {
  readonly importId: string;
  readonly afterCreatedAt?: string;
  readonly afterId?: string;
  readonly restartKey?: string;
}

export interface ScheduleImportExtrasOptions {
  readonly delayMs?: number;
  readonly continuation?: number;
  readonly restartKey?: string;
}

export interface ScheduleSlackProbeOptions {
  readonly importId: string;
  readonly continuation?: number;
  readonly delayMs?: number;
}

export interface ScheduleImportCreateCirclesOptions {
  readonly importId: string;
  readonly restartKey?: string;
}

export interface ScheduleSlackDmPairOptions {
  readonly importId: string;
  readonly fromSourceUserId: string;
  readonly toSourceUserId: string;
  readonly restartKey?: string;
}

export interface ScheduleMemberSuggestionsOptions {
  readonly importId: string;
  readonly run: string;
}

export interface ScheduleReplyChainsOptions {
  readonly importId: string;
}

type ScheduleResult = Effect.Effect<void, AddJobError | GetQueueError>;

export interface ChatImportSchedulingService {
  readonly proposal: (options: ScheduleImportProposalOptions) => ScheduleResult;
  readonly extras: (importId: string, options?: ScheduleImportExtrasOptions) => ScheduleResult;
  readonly messages: (partId: string, options?: ScheduleImportMessagesOptions) => ScheduleResult;
  readonly files: (options: ScheduleImportFilesOptions) => ScheduleResult;
  readonly promote: (options: ScheduleImportPromotionOptions) => ScheduleResult;
  readonly fold: (options: ScheduleImportFoldOptions) => ScheduleResult;
  readonly finalize: (options: ScheduleImportFinalizeOptions) => ScheduleResult;
  readonly indexConversations: (postIds: ReadonlyArray<string>) => ScheduleResult;
  readonly summarizePost: (options: ScheduleImportedPostSummaryOptions) => ScheduleResult;
  readonly recomputeTopCommenters: (postId: string) => ScheduleResult;
  readonly bindPost: (postId: string) => ScheduleResult;
  readonly avatars: (importId: string) => ScheduleResult;
  readonly materializeDms: (options: ScheduleSlackMaterializeDmsOptions) => ScheduleResult;
  readonly scopeEmoji: (importId: string) => ScheduleResult;
  readonly indexArchive: (options: ScheduleChatArchiveIndexOptions) => ScheduleResult;
  readonly probe: (options: ScheduleSlackProbeOptions) => ScheduleResult;
  readonly createCircles: (options: ScheduleImportCreateCirclesOptions) => ScheduleResult;
  readonly materializeDmPair: (options: ScheduleSlackDmPairOptions) => ScheduleResult;
  readonly memberSuggestions: (options: ScheduleMemberSuggestionsOptions) => ScheduleResult;
  readonly classifyReplyChains: (options: ScheduleReplyChainsOptions) => ScheduleResult;
  readonly structure: (options: ScheduleImportStructureOptions) => ScheduleResult;
  readonly bindReferences: (options: ScheduleImportBindReferencesOptions) => ScheduleResult;
  readonly historyPromises: (options: ScheduleImportHistoryPromisesOptions) => ScheduleResult;
}

export type ChatImportScheduledCall =
  | ({ readonly job: "proposal" } & ScheduleImportProposalOptions)
  | ({ readonly job: "extras"; readonly importId: string } & ScheduleImportExtrasOptions)
  | ({ readonly job: "messages"; readonly partId: string } & ScheduleImportMessagesOptions)
  | ({ readonly job: "files" } & ScheduleImportFilesOptions)
  | ({ readonly job: "promote" } & ScheduleImportPromotionOptions)
  | ({ readonly job: "fold" } & ScheduleImportFoldOptions)
  | ({ readonly job: "finalize" } & ScheduleImportFinalizeOptions)
  | { readonly job: "indexConversations"; readonly postIds: ReadonlyArray<string> }
  | ({ readonly job: "summarizePost" } & ScheduleImportedPostSummaryOptions)
  | { readonly job: "recomputeTopCommenters"; readonly postId: string }
  | { readonly job: "bindPost"; readonly postId: string }
  | { readonly job: "avatars"; readonly importId: string }
  | ({ readonly job: "materializeDms" } & ScheduleSlackMaterializeDmsOptions)
  | { readonly job: "scopeEmoji"; readonly importId: string }
  | ({ readonly job: "indexArchive" } & ScheduleChatArchiveIndexOptions)
  | ({ readonly job: "probe" } & ScheduleSlackProbeOptions)
  | ({ readonly job: "createCircles" } & ScheduleImportCreateCirclesOptions)
  | ({ readonly job: "materializeDmPair" } & ScheduleSlackDmPairOptions)
  | ({ readonly job: "memberSuggestions" } & ScheduleMemberSuggestionsOptions)
  | ({ readonly job: "classifyReplyChains" } & ScheduleReplyChainsOptions)
  | ({ readonly job: "structure" } & ScheduleImportStructureOptions)
  | ({ readonly job: "bindReferences" } & ScheduleImportBindReferencesOptions)
  | ({ readonly job: "historyPromises" } & ScheduleImportHistoryPromisesOptions);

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
  | "contrast"
  | "echo";

export interface TitleCorrection {
  readonly previousTitle: string;
  readonly violations: ReadonlyArray<TitleViolation>;
}
