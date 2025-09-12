import { redis } from "@/worker/redis";
import { log } from "@/log";
import { Worker } from "bullmq";
import {
  createAISummaryAndNotify,
  createAISummaryAndNotifyId,
  createAISummaryAndNotifySchema,
} from "@/worker/jobs";
import { posthog } from "@/posthog";
import { db } from "@/db";
import { captureException, close } from "@sentry/node";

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

const redisErrorHandler = (error: Error) => {
  captureException(error, {
    tags: {
      service: "redis",
    },
  });
  log.error(error, "Redis error");
};

const startupTasks = async () => {
  await db.$connect();
  await redis.on("error", redisErrorHandler);
};
const shutdownTasks = async () => {
  await worker.close();
  await db.$disconnect();
  await close(2000);
  await posthog.shutdown();
  await redis.quit();
};

worker.on("ready", async () => {
  log.info("Worker ready");
  await startupTasks();
});

worker.on("active", (job) => {
  log.info({ job }, "Job active");
});

worker.on("completed", (job) => {
  log.info({ job }, "Job completed");
});

worker.on("failed", (job, err) => {
  captureException(err, {
    tags: {
      service: "worker",
    },
  });
  log.error({ job, err }, "Job failed");
});

process.on("SIGTERM", async () => {
  log.info("SIGTERM received");
  await shutdownTasks();
});

process.on("SIGINT", async () => {
  log.info("SIGINT received");
  await shutdownTasks();
});
