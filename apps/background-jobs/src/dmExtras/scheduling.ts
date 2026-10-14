import type { Effect } from "effect";
import type { AddJobError, GetQueueError } from "#exports/errors/index";
import { Context } from "effect";

export interface DmWindowJob {
  readonly pairKey: string;
  readonly deadlineAt: number;
}

export interface CallPromisesJob {
  readonly callId: string;
  readonly transcriptVersion: number;
}

export type PromiseCheckPhase = "due" | "overdue" | "idle";

export interface PromiseCheckJob {
  readonly promiseId: string;
  readonly phase: PromiseCheckPhase;
  readonly dueAt: number | null;
  readonly checkKey: string;
}

export interface CallReminderJob {
  readonly callId: string;
  readonly scheduledForMs: number;
}

type DmExtrasSchedulingEffect = Effect.Effect<void, AddJobError | GetQueueError>;

export interface DmExtrasSchedulingService {
  readonly structure: (job: DmWindowJob) => DmExtrasSchedulingEffect;
  readonly pairMemory: (job: DmWindowJob) => DmExtrasSchedulingEffect;
  readonly callPromises: (job: CallPromisesJob) => DmExtrasSchedulingEffect;
  readonly promiseCheck: (job: PromiseCheckJob) => DmExtrasSchedulingEffect;
  readonly callReminder: (job: CallReminderJob) => DmExtrasSchedulingEffect;
}

export class DmExtrasScheduling extends Context.Tag(
  "@reintersect/background-jobs/DmExtrasScheduling",
)<DmExtrasScheduling, DmExtrasSchedulingService>() {}

export const dmWindowJobKey = ({ pairKey, deadlineAt }: DmWindowJob) => `${pairKey}-${deadlineAt}`;
