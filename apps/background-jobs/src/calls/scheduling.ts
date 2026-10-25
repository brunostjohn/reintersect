import type { CallNudgeReason } from "@reintersect/effect/calls";
import type { Effect } from "effect";
import type { AddJobError, AddNotificationError, GetQueueError } from "#exports/errors/index";
import { Context } from "effect";

export const SUMMARIZE_CALL_JOB_OPTIONS = {
  attempts: 2,
  backoff: { type: "exponential", delay: 30_000 },
} as const;

export const PUBLIC_RECAP_REVALIDATION_JOB_OPTIONS = {
  attempts: 3,
  backoff: { type: "exponential", delay: 5000 },
} as const;

export type CallCapPhase = "warn" | "end";

export interface ScheduleCallSummarizeOptions {
  readonly callId: string;
  readonly transcriptVersion: number;
  readonly processingAttempt: number;
}

export interface ScheduleCallFinalizeOptions {
  readonly callId: string;
  readonly attempt: number;
  readonly processingAttempt: number;
  readonly delayMs: number;
}

export interface ScheduleCallCapEndOptions {
  readonly callId: string;
  readonly startedAtMs: number;
  readonly phase: CallCapPhase;
  readonly delayMs: number;
}

export interface ScheduleCallListenOptions {
  readonly callId: string;
  readonly dispatchedAtMs: number;
  readonly delayMs?: number;
}

export interface ScheduleCallNudgeOptions {
  readonly callId: string;
  readonly memberId: string;
  readonly reason: CallNudgeReason;
  readonly entity: string | null;
  readonly quote: string | null;
  readonly askedByMemberId: string | null;
  readonly whileAway: boolean;
}

export interface SchedulePublicRecapRevalidationOptions {
  readonly callIds: readonly [string, ...string[]];
  readonly delayMs: number;
}

export type DmCallSettleTrigger = "timeout" | "declined" | "ended";

export interface ScheduleDmCallSettleOptions {
  readonly callId: string;
  readonly trigger: DmCallSettleTrigger;
  readonly delayMs: number;
}

export interface ScheduleRefineSpeakersOptions {
  readonly callId: string;
  readonly processingAttempt: number;
}

export interface ScheduleVoicesNudgeOptions {
  readonly callId: string;
  readonly delayMs: number;
}

export interface ScheduleRecapEmailOptions {
  readonly callInviteId: string;
  readonly sentBy?: { readonly memberId: string; readonly atMs: number };
}

type CallSchedulingEffect = Effect.Effect<void, AddJobError | GetQueueError>;

export interface CallSchedulingService {
  readonly scheduleSummarize: (options: ScheduleCallSummarizeOptions) => CallSchedulingEffect;
  readonly scheduleFinalize: (options: ScheduleCallFinalizeOptions) => CallSchedulingEffect;
  readonly scheduleCapEnd: (options: ScheduleCallCapEndOptions) => CallSchedulingEffect;
  readonly scheduleListen: (options: ScheduleCallListenOptions) => CallSchedulingEffect;
  readonly scheduleRemoveCallNotifications: (callId: string) => CallSchedulingEffect;
  readonly scheduleRecapEmail: (options: ScheduleRecapEmailOptions) => CallSchedulingEffect;
  readonly schedulePublicRecapRevalidation: (
    options: SchedulePublicRecapRevalidationOptions,
  ) => CallSchedulingEffect;
  readonly scheduleDmCallSettle: (options: ScheduleDmCallSettleOptions) => CallSchedulingEffect;
  readonly scheduleNudge: (
    options: ScheduleCallNudgeOptions,
  ) => Effect.Effect<void, AddNotificationError>;
  readonly scheduleRefineSpeakers: (options: ScheduleRefineSpeakersOptions) => CallSchedulingEffect;
  readonly scheduleVoicesNudge: (
    options: ScheduleVoicesNudgeOptions,
  ) => Effect.Effect<void, AddNotificationError>;
}

export class CallScheduling extends Context.Tag("@reintersect/background-jobs/CallScheduling")<
  CallScheduling,
  CallSchedulingService
>() {}
