import { log } from "@/worker/log";
import { captureException, close } from "@sentry/node";
import { db } from "@/db";
import { redis } from "@/worker/redis";
import { posthog } from "@/posthog";
import { Worker } from "bullmq";

const startupTasks = async () => {
  await db.$connect();
  await redis.on("error", redisErrorHandler);
};
const shutdownTasks = async (worker: Worker) => {
  await worker.close();
  await db.$disconnect();
  await close(2000);
  await posthog.shutdown();
  await redis.quit();
};

const redisErrorHandler = (error: Error) => {
  captureException(error, {
    tags: {
      service: "redis",
    },
  });
  log.error(error, "Redis error");
};

export const attachTasks = (worker: Worker) => {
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
    await shutdownTasks(worker);
  });

  process.on("SIGINT", async () => {
    log.info("SIGINT received");
    await shutdownTasks(worker);
  });
};
