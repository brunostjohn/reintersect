import type { WorkerOptions } from "bullmq";

export type JobWorkerOptions = Omit<WorkerOptions, "connection" | "telemetry">;

export type JobStallOptions = Required<
  Pick<WorkerOptions, "lockDuration" | "maxStalledCount" | "stalledInterval">
>;

export const SHORT_JOB_STALL_OPTIONS = {
  lockDuration: 60_000,
  maxStalledCount: 3,
  stalledInterval: 30_000,
} as const satisfies JobStallOptions;

export const LONG_RUNNING_JOB_STALL_OPTIONS = {
  lockDuration: 120_000,
  maxStalledCount: 1,
  stalledInterval: 60_000,
} as const satisfies JobStallOptions;

export const withStallDefaults = (options: JobWorkerOptions): JobWorkerOptions => ({
  ...SHORT_JOB_STALL_OPTIONS,
  ...options,
});
