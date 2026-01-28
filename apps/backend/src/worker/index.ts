import "@/worker/instrument";

import { redis } from "@/worker/redis";
import { Elysia } from "elysia";
import { db } from "@/db";
import { log } from "@/log";
import { prometheusPlugin } from "./metrics";
import { BunRuntime } from "@effect/platform-bun";
import { Effect, Layer } from "effect";
import { MainLiveUnmemoized } from "@/effects";
import { jobs } from "./jobsList";
import { Notifications } from "@/services";
import { NotificationsOnWorker, NotificationStream } from "@/worker/services";
import { NotificationsLive as NotificationsLiveHandler } from "./notificationHandler";
import { RetoolRPCService } from "./retoolRpc";
import { AddToWaitlist, GetWaitlist, AcceptFromWaitlist } from "./rpcs";

type JobLayers = (typeof jobs)[number]["layer"];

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

const allJobs = jobs.map((job) => job.layer) as JobLayers[];
const JobsLive = Layer.mergeAll(Layer.empty, ...allJobs).pipe(
  Layer.provide(
    MainLiveUnmemoized.pipe(
      Layer.merge(Notifications.Default),
      Layer.merge(NotificationsOnWorker.Default)
    )
  )
);

const NotificationsLive = NotificationsLiveHandler.pipe(
  Layer.provide(NotificationStream.Default),
  Layer.provide(MainLiveUnmemoized),
  Layer.provide(NotificationsOnWorker.Default)
);

const RetoolRpcLive = Layer.mergeAll(
  RetoolRPCService.layer,
  AddToWaitlist.layer,
  GetWaitlist.layer,
  AcceptFromWaitlist.layer
);

const AllLive = Layer.mergeAll(
  JobsLive,
  NotificationsLive,
  RetoolRpcLive.pipe(Layer.provide(RetoolRPCService.Default))
);

AllLive.pipe(Layer.launch, Effect.scoped, BunRuntime.runMain);
