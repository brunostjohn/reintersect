import "#instrument";

import { Reactivity } from "@effect/experimental";
import { HttpLayerRouter, HttpServerResponse } from "@effect/platform";
import { BunHttpServer } from "@effect/platform-bun";
import { PrismaClientService } from "@reintersect/database";
import { GenericError } from "@reintersect/effect/errors";
import { LivePrismaLayer, RedisClientService } from "@reintersect/effect/services";
import { Array, Duration, Effect, Layer, Logger, LogLevel, Option } from "effect";
import { assetRuntimeStatus } from "#assets/runtimeCheck";
import { env } from "#env";
import { BackgroundJobs } from "#exports/services/backgroundJobs";
import { Notifications } from "#exports/services/notifications";
import { ForceReleaseStuckGenerations } from "#jobs/forceReleaseStuckGenerations";
import { type JobLayers, jobsToConsume } from "#jobsList";
import { MainLive } from "#layers";
import { ConnectorSchedulerLive } from "#memory/connectorScheduler";
import { InitiationSchedulerLive } from "#memory/initiations/scheduler";
import { MemorySchedulerLive } from "#memory/scheduler";
import { NotificationsLive as NotificationsLiveHandler } from "#notificationHandler";
import { NotificationRelevanceSchedulerLive } from "#notifications/relevanceScheduler";
import { RetoolRPCService } from "#retoolRpc/index";
import {
  AcceptFromWaitlist,
  AddToWaitlist,
  BackfillAgentMemoryRpc,
  BackfillVideoFileNodesRpc,
  CountLegacyVideoFileNodesRpc,
  EnqueueImageTransformBackfill,
  EnqueuePageRenderBackfill,
  GetImageTransformBacklog,
  GetPageRenderBacklog,
  GetWaitlist,
  RetryFailedVideoIngestsRpc,
} from "#rpcs/index";
import { AgentReferenceSchedulerLive } from "#services/agentReferenceScheduler";
import { CodingRuntimeSchedulerLive } from "#services/codingRuntimeScheduler";
import { CronSchedulerLive } from "#services/cronScheduler";
import { CustomEmojiCaptionSchedulerLive } from "#services/customEmojiCaptionScheduler";
import { DecisionPipelineSchedulerLive } from "#services/decisionPipeline";
import { DocumentSummarySchedulerLive } from "#services/documentSummaryScheduler";
import { GenerationSchedulerLive } from "#services/generationScheduler";
import { SharpImageTransformLive } from "#services/imageTransform";
import { ImageTransformSchedulerLive } from "#services/imageTransformScheduler";
import { NotificationsOnWorker } from "#services/index";
import { MarketingSchedulerLive } from "#services/marketingScheduler";
import { PageRenderLive } from "#services/pageRender";
import { PageRenderBackfillSchedulerLive } from "#services/pageRenderBackfillScheduler";
import { QueuedMessageSchedulerLive } from "#services/queuedMessageScheduler";
import { SearchSyncSchedulerLive } from "#services/searchSyncScheduler";
import { WebPageSummarySchedulerLive } from "#services/webPageSummaryScheduler";
import { runWorkerMain } from "#shutdown";
import { VideoSchedulerLive } from "#videos/videoScheduler";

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

const allJobs = Array.map(
  jobsToConsume(env.DECISION_PROCESSING_ENABLED, env.AGENT_MEMORY_PROCESSING_ENABLED),
  (job) => job.layer,
) as JobLayers[];
const JobSchedulingLive = Layer.mergeAll(
  AgentReferenceSchedulerLive,
  CodingRuntimeSchedulerLive,
  QueuedMessageSchedulerLive,
  SearchSyncSchedulerLive,
  GenerationSchedulerLive,
  CronSchedulerLive,
  DecisionPipelineSchedulerLive,
  MarketingSchedulerLive,
  MemorySchedulerLive,
  InitiationSchedulerLive,
  ConnectorSchedulerLive,
  ImageTransformSchedulerLive,
  CustomEmojiCaptionSchedulerLive,
  DocumentSummarySchedulerLive,
  WebPageSummarySchedulerLive,
  PageRenderBackfillSchedulerLive,
  VideoSchedulerLive,
).pipe(Layer.provide(Layer.mergeAll(BackgroundJobs.Default, RedisClientService.Default)));
const PageRenderWorkerLive = PageRenderLive.pipe(
  Layer.provide(Layer.merge(MainLive, SharpImageTransformLive)),
);
const JobsLive = Layer.mergeAll(Layer.empty, ...allJobs).pipe(
  Layer.provide(
    MainLive.pipe(
      Layer.merge(BackgroundJobs.Default),
      Layer.merge(Notifications.Default),
      Layer.merge(NotificationsOnWorker.Default),
      Layer.merge(SharpImageTransformLive),
      Layer.merge(PageRenderWorkerLive),
      Layer.merge(JobSchedulingLive),
    ),
  ),
);

const NotificationSchedulingLive = NotificationRelevanceSchedulerLive.pipe(
  Layer.provide(Layer.mergeAll(BackgroundJobs.Default, RedisClientService.Default)),
);
const NotificationsLive = NotificationsLiveHandler.pipe(
  Layer.provide(MainLive),
  Layer.provide(NotificationsOnWorker.Default),
  Layer.provide(NotificationSchedulingLive),
);

const RetoolRpcLive = Layer.mergeAll(
  RetoolRPCService.layer,
  AddToWaitlist.layer,
  GetWaitlist.layer,
  AcceptFromWaitlist.layer,
  BackfillAgentMemoryRpc.layer,
  CountLegacyVideoFileNodesRpc.layer,
  BackfillVideoFileNodesRpc.layer,
  RetryFailedVideoIngestsRpc.layer,
  EnqueueImageTransformBackfill.layer,
  GetImageTransformBacklog.layer,
  EnqueuePageRenderBackfill.layer,
  GetPageRenderBacklog.layer,
);

const STARTUP_SWEEP_TIMEOUT = Duration.seconds(30);

const StuckGenerationSweepLive = Layer.effectDiscard(
  ForceReleaseStuckGenerations.run({}, Option.none()).pipe(
    Effect.timeout(STARTUP_SWEEP_TIMEOUT),
    Effect.catchAllCause((cause) =>
      Effect.logWarning("Failed to sweep stuck generations at startup", cause),
    ),
  ),
).pipe(
  Layer.provide(MainLive.pipe(Layer.merge(BackgroundJobs.Default), Layer.merge(JobSchedulingLive))),
  Layer.provide(JobsLive),
);

const minimumLogLevel = process.env.IN_PLAYWRIGHT ? LogLevel.Warning : LogLevel.Trace;
const RuntimeConfigurationLive = Layer.effectDiscard(
  Effect.logInfo("Configured worker runtime", {
    agentMemoryProcessingEnabled: env.AGENT_MEMORY_PROCESSING_ENABLED,
    decisionProcessingEnabled: env.DECISION_PROCESSING_ENABLED,
  }).pipe(
    Effect.zipRight(
      Effect.flatMap(assetRuntimeStatus, (status) =>
        Effect.if(status.sharp && status.unpdf && status.pdfium, {
          onTrue: () => Effect.logInfo("asset runtime", status),
          onFalse: () => Effect.logWarning("asset runtime is missing a module", status),
        }),
      ),
    ),
  ),
);

const AllLive = Layer.mergeAll(
  JobsLive,
  NotificationsLive,
  RetoolRpcLive.pipe(Layer.provide(RetoolRPCService.Default)),
  Http.pipe(Layer.provide([LivePrismaLayer, RedisClientService.Default])),
  RuntimeConfigurationLive,
  StuckGenerationSweepLive,
);

AllLive.pipe(
  Layer.launch,
  Logger.withMinimumLogLevel(minimumLogLevel),
  Effect.provide(Reactivity.layer),
  Effect.scoped,
  runWorkerMain,
);
