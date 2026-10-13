import type { Effect } from "effect";
import type { AddJobError, GetQueueError } from "#exports/errors/index";
import { Context, Option, pipe, Schema } from "effect";

export const MEMORY_EXTRACTION_DELAY_MS = 30_000;

export const MEMORY_PROFILE_REFRESH_DELAY_MS = 120_000;

export const MEMORY_PROFILE_REFRESH_INTERVAL_MS = 10_800_000;

const MEMORY_PROFILE_DEDUPLICATION_TTL_MS = 115_000;

export const MEMORY_EXTRACTION_JOB_OPTIONS = {
  attempts: 3,
  backoff: { type: "exponential", delay: 5000, jitter: 0.2 },
} as const;

const DEDUPLICATION_HEADROOM_MS = 1000;

export const memoryDeduplication = (id: string, delayMs: number) => ({
  id,
  ttl: Math.max(delayMs - DEDUPLICATION_HEADROOM_MS, 1),
  extend: true,
  replace: true,
});

export const memoryThrottleDeduplication = (id: string, delayMs: number) => ({
  id,
  ttl: Math.max(delayMs - DEDUPLICATION_HEADROOM_MS, 1),
});

export interface ScheduleProfileRefreshOptions {
  readonly bypassThrottle?: boolean;
  readonly organizationId: string;
  readonly scopeKey: string;
}

export const memoryProfileDeduplication = ({
  bypassThrottle = false,
  organizationId,
  scopeKey,
}: ScheduleProfileRefreshOptions) => ({
  id: `${bypassThrottle ? "memory-profile-bypass" : "memory-profile"}:${organizationId}:${scopeKey}`,
  ttl: MEMORY_PROFILE_DEDUPLICATION_TTL_MS,
  extend: true,
  replace: true,
});

export interface ScheduleDeferredProfileRefreshOptions {
  readonly delayMs: number;
  readonly organizationId: string;
  readonly scopeKey: string;
}

export const memoryProfileDeferredDeduplication = ({
  delayMs,
  organizationId,
  scopeKey,
}: ScheduleDeferredProfileRefreshOptions) =>
  memoryThrottleDeduplication(`memory-profile-deferred:${organizationId}:${scopeKey}`, delayMs);

export interface ProfileRefreshDeferralOptions {
  readonly nowMillis: number;
  readonly summarizedAt: Option.Option<Date>;
}

export const profileRefreshDeferralMs = ({
  nowMillis,
  summarizedAt,
}: ProfileRefreshDeferralOptions) =>
  pipe(
    summarizedAt,
    Option.map((at) => at.getTime() + MEMORY_PROFILE_REFRESH_INTERVAL_MS - nowMillis),
    Option.filter((remainingMs) => remainingMs > 0),
  );

export const memoryDecisionMirrorKey = (decisionId: string) => `memory-decision-${decisionId}`;

export const MemoryReinforcementReasonSchema = Schema.Literal("injected", "searched", "remembered");

export type MemoryReinforcementReason = typeof MemoryReinforcementReasonSchema.Type;

export interface ScheduleMemoryReinforcementOptions {
  readonly memoryIds: ReadonlyArray<string>;
  readonly organizationId: string;
  readonly reason: MemoryReinforcementReason;
  readonly streamId: string;
  readonly usedAtMillis: number;
}

export const memoryReinforcementKey = (streamId: string, reason: MemoryReinforcementReason) =>
  `memory-reinforce-${streamId}-${reason}`;

export interface ScheduleDecisionMirrorOptions {
  readonly decisionId: string;
  readonly postId: string;
}

export interface ScheduleConversationExtractionOptions {
  readonly conversationId: string;
}

export interface RescheduleConversationExtractionOptions
  extends ScheduleConversationExtractionOptions {
  readonly attachmentsWaited?: boolean;
  readonly delayMs: number;
}

export interface ScheduleCodingSessionExtractionOptions {
  readonly delayMs?: number;
  readonly organizationId: string;
  readonly sessionId: string;
  readonly throttle?: boolean;
}

export interface ScheduleIngestedCodingSessionExtractionOptions {
  readonly final: boolean;
  readonly oldestPendingAt: Date;
  readonly organizationId: string;
  readonly sessionId: string;
}

export interface ScheduleDerivedPostLinksOptions {
  readonly postId: string;
}

export interface ScheduleMemoryClarificationOptions {
  readonly candidateMemberIds: ReadonlyArray<string>;
  readonly newHolderMemberId: string;
  readonly postId: string;
  readonly question: string;
  readonly role: string;
  readonly roleSlug: string;
}

export const memoryClarificationKey = ({
  postId,
  roleSlug,
}: {
  readonly postId: string;
  readonly roleSlug: string;
}) => `${postId}-${roleSlug}`;

export interface SchedulePostExtractionOptions {
  readonly delayMs?: number;
  readonly postId: string;
}

export interface CallTranscriptVersionOptions {
  readonly callId: string;
  readonly transcriptVersion: number;
}

export interface ScheduleCallExtractionOptions extends CallTranscriptVersionOptions {
  readonly delayMs?: number;
}

export const memoryCallExtractionKey = ({
  callId,
  transcriptVersion,
}: CallTranscriptVersionOptions) => `memories:${callId}:${transcriptVersion}`;

export type ScheduleCallMirrorOptions = CallTranscriptVersionOptions;

export const memoryCallMirrorKey = ({ callId, transcriptVersion }: ScheduleCallMirrorOptions) =>
  `memory-call-mirror-${callId}-v${transcriptVersion}`;

export interface ScheduleChatImportMemoryOptions {
  readonly importId: string;
  readonly restartKey?: string;
  readonly startedAtMs?: number;
  readonly unitsDone: number;
}

export const chatImportMemoryKey = ({
  importId,
  restartKey,
  unitsDone,
}: ScheduleChatImportMemoryOptions) =>
  `slack-import-memory-${importId}-${unitsDone}${restartKey === undefined ? "" : `-${restartKey}`}`;

export type MemoryBackfillPhase = "decisions" | "conversations" | "posts";

export interface MemoryBackfillCursor {
  readonly at: string;
  readonly id: string;
}

export interface MemoryBackfillProgress {
  readonly added: number;
  readonly conversations: number;
  readonly decisions: number;
  readonly droppedInvalid: number;
  readonly failed: number;
  readonly posts: number;
  readonly skippedDuplicate: number;
  readonly startedAtMs: number;
  readonly superseded: number;
}

export interface ScheduleBackfillOptions {
  readonly cursor?: MemoryBackfillCursor | null;
  readonly delayMs?: number;
  readonly includePosts: boolean;
  readonly organizationId: string;
  readonly phase?: MemoryBackfillPhase;
  readonly progress?: MemoryBackfillProgress;
  readonly runId: string;
}

export interface MemoryBackfillKeyOptions {
  readonly cursor: MemoryBackfillCursor | null;
  readonly organizationId: string;
  readonly phase: MemoryBackfillPhase;
  readonly runId: string;
}

export const memoryBackfillKey = ({
  cursor,
  organizationId,
  phase,
  runId,
}: MemoryBackfillKeyOptions) =>
  `backfill-agent-memory-${organizationId}-${runId}-${phase}${cursor === null ? "" : `-${cursor.id}`}`;

export interface MemorySchedulingService {
  readonly scheduleConversationExtraction: (
    options: ScheduleConversationExtractionOptions,
  ) => Effect.Effect<void, AddJobError | GetQueueError>;
  readonly rescheduleConversationExtraction: (
    options: RescheduleConversationExtractionOptions,
  ) => Effect.Effect<void, AddJobError | GetQueueError>;
  readonly scheduleProfileRefresh: (
    options: ScheduleProfileRefreshOptions,
  ) => Effect.Effect<void, AddJobError | GetQueueError>;
  readonly scheduleDeferredProfileRefresh: (
    options: ScheduleDeferredProfileRefreshOptions,
  ) => Effect.Effect<void, AddJobError | GetQueueError>;
  readonly scheduleDecisionMirror: (
    options: ScheduleDecisionMirrorOptions,
  ) => Effect.Effect<void, AddJobError | GetQueueError>;
  readonly scheduleCodingSessionExtraction: (
    options: ScheduleCodingSessionExtractionOptions,
  ) => Effect.Effect<void, AddJobError | GetQueueError>;
  readonly scheduleIngestedCodingSessionExtraction: (
    options: ScheduleIngestedCodingSessionExtractionOptions,
  ) => Effect.Effect<void, AddJobError | GetQueueError>;
  readonly schedulePostExtraction: (
    options: SchedulePostExtractionOptions,
  ) => Effect.Effect<void, AddJobError | GetQueueError>;
  readonly scheduleCallExtraction: (
    options: ScheduleCallExtractionOptions,
  ) => Effect.Effect<void, AddJobError | GetQueueError>;
  readonly scheduleCallMirror: (
    options: ScheduleCallMirrorOptions,
  ) => Effect.Effect<void, AddJobError | GetQueueError>;
  readonly scheduleBackfill: (
    options: ScheduleBackfillOptions,
  ) => Effect.Effect<void, AddJobError | GetQueueError>;
  readonly scheduleChatImportMemory: (
    options: ScheduleChatImportMemoryOptions,
  ) => Effect.Effect<void, AddJobError | GetQueueError>;
  readonly scheduleDerivedPostLinks: (
    options: ScheduleDerivedPostLinksOptions,
  ) => Effect.Effect<void, AddJobError | GetQueueError>;
  readonly scheduleMemoryReinforcement: (
    options: ScheduleMemoryReinforcementOptions,
  ) => Effect.Effect<void, AddJobError | GetQueueError>;
  readonly scheduleMemoryClarification: (
    options: ScheduleMemoryClarificationOptions,
  ) => Effect.Effect<void, AddJobError | GetQueueError>;
}

export class MemoryScheduling extends Context.Tag("@reintersect/background-jobs/MemoryScheduling")<
  MemoryScheduling,
  MemorySchedulingService
>() {}
