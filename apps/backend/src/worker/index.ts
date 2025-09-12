import "@/worker/instrument";
import { redis } from "@/worker/redis";
import { Worker } from "bullmq";
import {
  createAISummaryAndNotify,
  createAISummaryAndNotifyId,
  createAISummaryAndNotifySchema,
} from "@/worker/jobs";
import { attachTasks } from "@/worker/tasks";

const worker = new Worker(
  "reintersect-background-jobs",
  async ({ name, data }) => {
    if (name.startsWith(createAISummaryAndNotifyId)) {
      const payload = createAISummaryAndNotifySchema.parse(data);
      await createAISummaryAndNotify(payload);
    }
  },
  {
    // @ts-expect-error - this is fine
    connection: redis,
    removeOnComplete: {
      count: 1000,
    },
    removeOnFail: {
      count: 5000,
    },
    concurrency: 50,
  }
);

attachTasks(worker);
