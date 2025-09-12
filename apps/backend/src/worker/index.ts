import "@/worker/instrument";
import { redis } from "@/worker/redis";
import { Worker } from "bullmq";
import { jobs } from "@/worker/jobs";
import { attachTasks } from "@/worker/tasks";

const worker = new Worker(
  "reintersect-background-jobs",
  async ({ name, data }) => {
    for (const job of jobs) {
      if (job.isJob(name)) {
        await job.runWrapped(data);
      }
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
