import "@/worker/instrument";

import { Reactivity } from "@effect/experimental";
import { HttpLayerRouter, HttpServerResponse } from "@effect/platform";
import { BunHttpServer, BunRuntime } from "@effect/platform-bun";
import { PrismaClientService } from "@reintersect/database";
import { Effect, Layer, Logger, LogLevel } from "effect";
import { dev } from "@/dev";
import { MainLiveUnmemoized } from "@/effects";
import { GenericError } from "@/errors";
import { LivePrismaLayer, Notifications, RedisClientService } from "@/services";
import { NotificationStream, NotificationsOnWorker } from "@/worker/services";
import { jobs } from "./jobsList";
import { NotificationsLive as NotificationsLiveHandler } from "./notificationHandler";
import { RetoolRPCService } from "./retoolRpc";
import { AcceptFromWaitlist, AddToWaitlist, GetWaitlist } from "./rpcs";

type JobLayers = (typeof jobs)[number]["layer"];

const HealthzLive = HttpLayerRouter.add(
  "GET",
  "/healthz",
  Effect.fn("healthz")(function* () {
    const redis = yield* RedisClientService;
    const db = yield* PrismaClientService;

    yield* redis.ping;

    yield* Effect.tryPromise({
      try: async () => await db.$queryRaw`SELECT 1`,
      catch: () => new GenericError({ message: "Failed to query database" }),
    });

    return HttpServerResponse.text("OK");
  }),
);

const AllRoutes = Layer.mergeAll(HealthzLive);

const Http = HttpLayerRouter.serve(AllRoutes).pipe(
  Layer.provide(BunHttpServer.layer({ port: process.env.IN_PLAYWRIGHT ? 3008 : 3001 })),
);

const allJobs = jobs.map((job) => job.layer) as JobLayers[];
const JobsLive = Layer.mergeAll(Layer.empty, ...allJobs).pipe(
  Layer.provide(
    MainLiveUnmemoized.pipe(
      Layer.merge(Notifications.Default),
      Layer.merge(NotificationsOnWorker.Default),
    ),
  ),
);

const NotificationsLive = NotificationsLiveHandler.pipe(
  Layer.provide(NotificationStream.Default),
  Layer.provide(MainLiveUnmemoized),
  Layer.provide(NotificationsOnWorker.Default),
);

const RetoolRpcLive = Layer.mergeAll(
  RetoolRPCService.layer,
  AddToWaitlist.layer,
  GetWaitlist.layer,
  AcceptFromWaitlist.layer,
);

const AllLive = Layer.mergeAll(
  JobsLive,
  NotificationsLive,
  RetoolRpcLive.pipe(Layer.provide(RetoolRPCService.Default)),
  Http.pipe(Layer.provide([LivePrismaLayer, RedisClientService.Default])),
);

AllLive.pipe(
  Layer.launch,
  Logger.withMinimumLogLevel(LogLevel.Trace),
  Effect.provide(dev ? Logger.pretty : Layer.empty),
  Effect.provide(Reactivity.layer),
  Effect.scoped,
  BunRuntime.runMain,
);
