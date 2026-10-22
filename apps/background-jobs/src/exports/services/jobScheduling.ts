import type { JobsOptions } from "bullmq";
import type { Schema } from "effect";
import type { JobDefinitions } from "#jobDefinitionsList";

type ScheduleJobRequestFor<Job extends JobDefinitions> = {
  readonly idempotencyKey?: string;
  readonly payload: Schema.Schema.Type<Job["payload"]>;
} & JobsOptions;

type ScheduleJobArgumentsFor<Job extends JobDefinitions> = Job extends JobDefinitions
  ? readonly [jobId: Job["id"], request: ScheduleJobRequestFor<Job>]
  : never;

export type ScheduleJobArguments = ScheduleJobArgumentsFor<JobDefinitions>;

type ScheduledJobFor<Job extends JobDefinitions> = Job extends JobDefinitions
  ? {
      readonly idempotencyKey?: string;
      readonly jobId: Job["id"];
      readonly options: JobsOptions;
      readonly payload: Schema.Schema.Type<Job["payload"]>;
    }
  : never;

export type ScheduledJob = ScheduledJobFor<JobDefinitions>;
