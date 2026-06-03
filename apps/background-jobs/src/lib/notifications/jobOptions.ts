import type { JobsOptions, QueueOptions } from "bullmq";

export const notificationJobDefaultOptions = {
  attempts: 5,
  backoff: {
    type: "exponential",
    delay: 1000,
  },
} satisfies JobsOptions;

export const createNotificationQueueOptions = (connection: QueueOptions["connection"]) => ({
  connection,
  defaultJobOptions: notificationJobDefaultOptions,
});
