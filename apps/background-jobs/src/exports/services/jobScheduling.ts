import type { JobsOptions } from "bullmq";
import type { Schema } from "effect";
import type { Jobs } from "#jobsList";

type ScheduleJobRequestFor<Job extends Jobs> = {
  readonly idempotencyKey?: string;
  readonly payload: Schema.Schema.Type<Job["payload"]>;
} & JobsOptions;

type ScheduleJobArgumentsFor<Job extends Jobs> = Job extends Jobs
  ? readonly [jobId: Job["id"], request: ScheduleJobRequestFor<Job>]
  : never;

export type ScheduleJobArguments = ScheduleJobArgumentsFor<Jobs>;

type ScheduledJobFor<Job extends Jobs> = Job extends Jobs
  ? {
      readonly idempotencyKey?: string;
      readonly jobId: Job["id"];
      readonly options: JobsOptions;
      readonly payload: Schema.Schema.Type<Job["payload"]>;
    }
  : never;

export type ScheduledJob = ScheduledJobFor<Jobs>;
