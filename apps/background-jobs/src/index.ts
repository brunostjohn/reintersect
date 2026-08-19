import "#instrument";

import { Reactivity } from "@effect/experimental";
import { HttpLayerRouter, HttpServerResponse } from "@effect/platform";
import { BunHttpServer, BunRuntime } from "@effect/platform-bun";
import { PrismaClientService } from "@reintersect/database";
import { GenericError } from "@reintersect/effect/errors";
import { LivePrismaLayer, RedisClientService } from "@reintersect/effect/services";
import { Effect, Layer, Logger, LogLevel } from "effect";
import { BackgroundJobs } from "#exports/services/backgroundJobs";
import { Notifications } from "#exports/services/notifications";
import { jobs } from "#jobsList";
import { MainLive } from "#layers";
import { NotificationsLive as NotificationsLiveHandler } from "#notificationHandler";
import { RetoolRPCService } from "#retoolRpc/index";
import { AcceptFromWaitlist, AddToWaitlist, GetWaitlist } from "#rpcs/index";
import { CronSchedulerLive } from "#services/cronScheduler";
import { DecisionPipelineSchedulerLive } from "#services/decisionPipeline";
import { NotificationsOnWorker } from "#services/index";
import { SearchSyncSchedulerLive } from "#services/searchSyncScheduler";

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
  Layer.provide(
    BunHttpServer.layer({
      port: Number(
        process.env.STACK_WORKER_PORT ??
          process.env.PORT ??
          (process.env.IN_PLAYWRIGHT ? 3008 : 3001),
      ),
    }),
  ),
);

const allJobs = jobs.map((job) => job.layer) as JobLayers[];
const JobSchedulingLive = Layer.mergeAll(
  SearchSyncSchedulerLive,
  CronSchedulerLive,
  DecisionPipelineSchedulerLive,
).pipe(Layer.provide(BackgroundJobs.Default));
const JobsLive = Layer.mergeAll(Layer.empty, ...allJobs).pipe(
  Layer.provide(
    MainLive.pipe(
      Layer.merge(Notifications.Default),
      Layer.merge(NotificationsOnWorker.Default),
      Layer.merge(JobSchedulingLive),
    ),
  ),
);

const NotificationsLive = NotificationsLiveHandler.pipe(
  Layer.provide(MainLive),
  Layer.provide(NotificationsOnWorker.Default),
);

const RetoolRpcLive = Layer.mergeAll(
  RetoolRPCService.layer,
  AddToWaitlist.layer,
  GetWaitlist.layer,
  AcceptFromWaitlist.layer,
);

const minimumLogLevel = process.env.IN_PLAYWRIGHT ? LogLevel.Warning : LogLevel.Trace;

const AllLive = Layer.mergeAll(
  JobsLive,
  NotificationsLive,
  RetoolRpcLive.pipe(Layer.provide(RetoolRPCService.Default)),
  Http.pipe(Layer.provide([LivePrismaLayer, RedisClientService.Default])),
);

AllLive.pipe(
  Layer.launch,
  Logger.withMinimumLogLevel(minimumLogLevel),
  Effect.provide(Reactivity.layer),
  Effect.scoped,
  BunRuntime.runMain,
);
