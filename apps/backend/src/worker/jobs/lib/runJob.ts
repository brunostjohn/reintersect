import { jobs } from "@/worker/jobsList";
import { backgroundJobs } from "@/queues";
import { JobsOptions } from "bullmq";
import { z } from "zod";
import { startSpan, getTraceData } from "@sentry/node";
import { createId } from "@paralleldrive/cuid2";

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

  await startSpan(
    {
      op: "queue.publish",
      name: "background-jobs-producer",
      attributes: {
        "messaging.message.id": idempotencyKey,
        "messaging.destination.name": "background-jobs",
        "messaging.message.body.size": JSON.stringify(payload).length,
      },
    },
    async () => {
      const { "sentry-trace": sentryTrace, baggage: sentryBaggage } = getTraceData();
      await backgroundJobs.add(
        `${jobId}-${idempotencyKey}`,
        { payload, sentryTrace, sentryBaggage, timestamp: Date.now(), id: createId(), jobId },
        options
      );
    }
  );
};
