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
import { notifications } from "./notificationsList";
import { EnvLayer } from "@/workflows/engine";
import { BunRuntime } from "@effect/platform-bun";
import { Effect, Layer } from "effect";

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
  .listen(process.env.IN_PLAYWRIGHT ? 3008 : 3001);

const worker = new Worker(
  "{reintersect-background-jobs}",
  async (jobReceived) => {
    let foundJob = false;

    for (const job of jobs) {
      if (job.isJob(jobReceived.name)) {
        log.info({ job: job.id }, "Running job");
        await job.runWrapped(jobReceived);
        foundJob = true;
      }
    }

    for (const notificationJob of notifications) {
      if (!notificationJob.isDigested && notificationJob.isJob(jobReceived.name)) {
        log.info({ job: notificationJob.id }, "Running job");
        await notificationJob.runWrapped(jobReceived);
        foundJob = true;
      }

      if (notificationJob.isDigested) {
        if (notificationJob.first.isJob(jobReceived.name)) {
          log.info({ job: notificationJob.first.id }, "Running job");
          await notificationJob.first.runWrapped(jobReceived);
          foundJob = true;
        }

        if (notificationJob.digested.isJob(jobReceived.name)) {
          log.info({ job: notificationJob.digested.id }, "Running job");
          const payload = notificationJob.digested.parsePayload(jobReceived.data);
          await notificationJob.digested.run(payload);
          foundJob = true;
        }
      }
    }

    if (!foundJob) {
      log.error(jobReceived, "Unknown job received");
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

EnvLayer.pipe(Layer.launch, Effect.scoped, BunRuntime.runMain);
