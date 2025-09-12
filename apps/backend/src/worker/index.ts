import "@/worker/instrument";
import { redis } from "@/worker/redis";
import { Worker } from "bullmq";
import { attachTasks } from "@/worker/tasks";
import { jobs } from "@/worker/jobsList";
import { Elysia } from "elysia";
import { db } from "@/db";
import { log } from "@/log";
import { BullMQOtel } from "bullmq-otel";
import { prometheusPlugin } from "./metrics";

new Elysia()
  .use(
    prometheusPlugin({
      metricsPath: "/metrics",
      staticLabels: { service: "reintersect-background-jobs" },
      dynamicLabels: {
        userAgent: (ctx) => ctx.request.headers.get("user-agent") ?? "unknown",
      },
    })
  )
  .get("/healthz", async () => {
    try {
      await redis.ping();
      await db.$queryRaw`SELECT 1`;
      return "OK";
    } catch (e) {
      log.error({ e }, "Health check failed");
      return new Response("NOT OK", { status: 500 });
    }
  })
  .listen(3000);

const worker = new Worker(
  "{reintersect-background-jobs}",
  async (jobReceived) => {
    for (const job of jobs) {
      if (job.isJob(jobReceived.name)) {
        await job.runWrapped(jobReceived);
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
    telemetry: new BullMQOtel("background-jobs"),
  }
);

attachTasks(worker);
