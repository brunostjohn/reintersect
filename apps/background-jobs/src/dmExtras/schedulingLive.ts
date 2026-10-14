import type {
  CallPromisesJob,
  CallReminderJob,
  DmWindowJob,
  PromiseCheckJob,
} from "./scheduling.ts";
import { Clock, Effect, Layer } from "effect";
import { scheduleCallReminder } from "#calls/createCall";
import { BackgroundJobs } from "#exports/services/backgroundJobs";
import {
  CALL_PROMISES_JOB,
  DM_EXTRAS_JOB_OPTIONS,
  DM_PAIR_MEMORY_JOB,
  DM_STRUCTURE_JOB,
  PROMISE_CHECK_JOB,
} from "./constants.ts";
import { DmExtrasScheduling, dmWindowJobKey } from "./scheduling.ts";

const delayUntil = (deadlineAt: number, nowMs: number) => Math.max(0, deadlineAt - nowMs);

export const DmExtrasSchedulingLive = Layer.effect(
  DmExtrasScheduling,
  Effect.map(BackgroundJobs, (schedule) => ({
    structure: Effect.fn("dmExtras.schedule.structure")(function* (job: DmWindowJob) {
      const nowMs = yield* Clock.currentTimeMillis;

      yield* schedule(DM_STRUCTURE_JOB, {
        payload: job,
        idempotencyKey: dmWindowJobKey(job),
        delay: delayUntil(job.deadlineAt, nowMs),
        ...DM_EXTRAS_JOB_OPTIONS,
      });
    }),
    pairMemory: Effect.fn("dmExtras.schedule.pairMemory")(function* (job: DmWindowJob) {
      const nowMs = yield* Clock.currentTimeMillis;

      yield* schedule(DM_PAIR_MEMORY_JOB, {
        payload: job,
        idempotencyKey: dmWindowJobKey(job),
        delay: delayUntil(job.deadlineAt, nowMs),
        ...DM_EXTRAS_JOB_OPTIONS,
      });
    }),
    callPromises: ({ callId, transcriptVersion }: CallPromisesJob) =>
      schedule(CALL_PROMISES_JOB, {
        payload: { callId, transcriptVersion },
        idempotencyKey: `${callId}-${transcriptVersion}`,
        ...DM_EXTRAS_JOB_OPTIONS,
      }).pipe(Effect.asVoid),
    promiseCheck: (job: PromiseCheckJob) =>
      schedule(PROMISE_CHECK_JOB, {
        payload: job,
        idempotencyKey: `${job.promiseId}-${job.checkKey.replaceAll(":", "-")}`,
        ...DM_EXTRAS_JOB_OPTIONS,
      }).pipe(Effect.asVoid),
    callReminder: Effect.fn("dmExtras.schedule.callReminder")(function* ({
      callId,
      scheduledForMs,
    }: CallReminderJob) {
      const nowMs = yield* Clock.currentTimeMillis;

      yield* scheduleCallReminder({ callId, scheduledForMs, nowMs }).pipe(
        Effect.provideService(BackgroundJobs, schedule),
      );
    }),
  })),
);
