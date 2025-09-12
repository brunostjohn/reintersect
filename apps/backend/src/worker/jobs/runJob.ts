import { jobs } from "@/worker/jobsList";
import { backgroundJobs } from "@/queues";
import { JobsOptions } from "bullmq";
import { z } from "zod";

export type JobIds = (typeof jobs)[number]["id"];
export type JobPayloads = {
  [K in JobIds]: Extract<(typeof jobs)[number], { id: K }>["payload"];
};

interface RunJobOptions<Id extends JobIds> extends JobsOptions {
  idempotencyKey: string;
  payload: z.infer<JobPayloads[Id]>;
}

export const runJob = async <Id extends JobIds>(
  jobId: Id,
  { idempotencyKey, payload, ...options }: RunJobOptions<Id>
) => {
  const job = jobs.find((job) => job.id === jobId);
  if (!job) {
    throw new Error(`Job ${jobId} not found`);
  }

  await backgroundJobs.add(`${jobId}-${idempotencyKey}`, payload, options);
};
