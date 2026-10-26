import "#instrument";

import { Reactivity } from "@effect/experimental";
import { FetchHttpClient, HttpLayerRouter, HttpServerResponse } from "@effect/platform";
import { BunHttpServer } from "@effect/platform-bun";
import { PrismaClientService } from "@reintersect/database";
import { GenericError } from "@reintersect/effect/errors";
import {
  DeepgramBatchTranscriptionLive,
  DeepgramLiveTranscriptionLive,
  Discord,
  DiscordConnect,
  LiveKit,
  LivePrismaLayer,
  Persons,
  RedisClientService,
  Slack,
  SpeakerDiarizationLive,
  SpeakerEmbeddingLive,
  Voiceprints,
} from "@reintersect/effect/services";
import { Array, Duration, Effect, Layer, Logger, LogLevel, Option } from "effect";
import { ActivitySummarySchedulingLive } from "#activity/summary/schedulingLive";
import { AppPublishSchedulerLive } from "#ai/tools/appBuilder/publishScheduler";
import { McpSnapshotSchedulerLive } from "#ai/tools/integrations/mcpSnapshotScheduler";
import { AppDeliveryLive } from "#apps/delivery/live";
import { assetRuntimeStatus } from "#assets/runtimeCheck";
import { BackfillRunnerLive } from "#backfills/central/runtime";
import { BackfillSchedulingLive } from "#backfills/central/scheduling";
import { CallSchedulerLive } from "#calls/callScheduler";
import { CallLiveHooksLive } from "#calls/live/echoHooks";
import { CallMinuteModelLive } from "#calls/live/minuteModel";
import { CallRoomSessions } from "#calls/live/roomSession";
import { CallSideEffectsLive } from "#calls/sideEffects";
import { ChatImportSchedulerLive } from "#chatImport/scheduler";
import { CircleAgentCallCreatorLive } from "#circleAgent/callCreator";
import { CircleAgentCheckBackSchedulerLive } from "#circleAgent/checkBackScheduler";
import { CircleAgentRunReportSchedulerLive } from "#circleAgent/runReport/scheduler";
import { CircleAgentSchedulerLive } from "#circleAgent/scheduler";
import { CircleAgentUnpromptedSchedulingLive } from "#circleAgent/unpromptedScheduling";
import { StructuringSchedulingLive } from "#circleChat/jobs/scheduler";
import { CircleChatPeriodicSchedulerLive } from "#circleChat/periodicScheduler";
import { CircleChatSchedulingLive } from "#circleChat/schedulingLive";
import { ConnectChatRosterSchedulerLive } from "#connect/chat/rosterScheduler";
import { ConnectDiscordGatewayLive } from "#connect/discord/gateway/live";
import { ConnectLive } from "#connect/live";
import { DmExtrasActivitySourcesLive } from "#dmExtras/activitySources";
import { DmAgentVideoWaitSchedulerLive } from "#dmExtras/agent/videoWaitScheduler";
import { DmExtrasSchedulingLive } from "#dmExtras/schedulingLive";
import { env } from "#env";
import { BackgroundJobs } from "#exports/services/backgroundJobs";
import { Notifications } from "#exports/services/notifications";
import { ConnectChatRosterReconcile } from "#jobs/connectChatRosterReconcile";
import { ConnectorToolCatalogBootLive } from "#jobs/connectorToolCatalogBoot";
import { ExpireStuckAppInvocations } from "#jobs/expireStuckAppInvocations";
import { ForceReleaseStuckGenerations } from "#jobs/forceReleaseStuckGenerations";
import { type JobLayers, jobsToConsume } from "#jobsList";
import { MainLive } from "#layers";
import { ConnectorSchedulerLive } from "#memory/connectorScheduler";
import { InitiationSchedulerLive } from "#memory/initiations/scheduler";
import { MemorySchedulerLive } from "#memory/scheduler";
import { WarmupSchedulerLive } from "#modelWarmup/scheduler";
import { WarmupSenderLive } from "#modelWarmup/sender";
import { NotificationsLive as NotificationsLiveHandler } from "#notificationHandler";
import { CircleChatNotificationSchedulingLive } from "#notifications/circleChat/schedulingLive";
import { NotificationRelevanceSchedulerLive } from "#notifications/relevanceScheduler";
import { RetoolRPCService } from "#retoolRpc/index";
import {
  ApproveDomain,
  ControlBackfillRun,
  CreateInviteCode,
  GetBackfillRun,
  LetSomeoneIn,
  LinkProspectCircle,
  ListApprovedDomains,
  ListBackfillRunItems,
  ListBackfillRuns,
  ListBackfills,
  ListBackfillWorkspaces,
  ListInviteCodes,
  ListProspectCircles,
  ListWaitlist,
  RemoveApprovedDomain,
  RevokeAccess,
  RevokeInviteCode,
  SendYoureInEmail,
  StartBackfillRun,
  UnlinkProspectCircle,
  UpdateInviteCode,
} from "#rpcs/index";
import { AgentReferenceSchedulerLive } from "#services/agentReferenceScheduler";
import { AgentTurnResumeSchedulerLive } from "#services/agentTurnResumeScheduler";
import { CallDebriefSchedulerLive } from "#services/callDebriefScheduler";
import { CallDoItSchedulerLive } from "#services/callDoItScheduler";
import {
  CodingRuntimeSchedulerLive,
  HarnessBackupSchedulerLive,
} from "#services/codingRuntimeScheduler";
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
import { WaitlistStreamSchedulerLive } from "#services/waitlistStreamScheduler";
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
  AgentTurnResumeSchedulerLive,
  AppPublishSchedulerLive,
  BackfillSchedulingLive,
  McpSnapshotSchedulerLive,
  CallDebriefSchedulerLive,
  CallDoItSchedulerLive,
  CodingRuntimeSchedulerLive,
  HarnessBackupSchedulerLive,
  QueuedMessageSchedulerLive,
  SearchSyncSchedulerLive,
  GenerationSchedulerLive,
  CronSchedulerLive,
  DecisionPipelineSchedulerLive,
  MarketingSchedulerLive,
  MemorySchedulerLive,
  CallSchedulerLive,
  InitiationSchedulerLive,
  ConnectorSchedulerLive,
  ImageTransformSchedulerLive,
  CustomEmojiCaptionSchedulerLive,
  DocumentSummarySchedulerLive,
  WebPageSummarySchedulerLive,
  PageRenderBackfillSchedulerLive,
  VideoSchedulerLive,
  ChatImportSchedulerLive,
  CircleAgentSchedulerLive,
  CircleAgentCheckBackSchedulerLive,
  CircleAgentRunReportSchedulerLive,
  CircleAgentUnpromptedSchedulingLive.pipe(Layer.provide(MainLive)),
  ConnectChatRosterSchedulerLive,
  WarmupSchedulerLive,
  WaitlistStreamSchedulerLive,
  CircleChatSchedulingLive,
  CircleChatNotificationSchedulingLive,
  ActivitySummarySchedulingLive,
  StructuringSchedulingLive,
  CircleChatPeriodicSchedulerLive,
  DmExtrasSchedulingLive,
  DmAgentVideoWaitSchedulerLive,
  ConnectorToolCatalogBootLive,
).pipe(
  Layer.provide(
    Layer.mergeAll(BackgroundJobs.Default, Notifications.Default, RedisClientService.Default),
  ),
);
const SlackLive = Slack.Default.pipe(Layer.provide(FetchHttpClient.layer));
const PageRenderWorkerLive = PageRenderLive.pipe(
  Layer.provide(Layer.merge(MainLive, SharpImageTransformLive)),
);
const WorkerDependenciesLive = Layer.mergeAll(
  MainLive,
  BackgroundJobs.Default,
  Notifications.Default,
  NotificationsOnWorker.Default,
  SharpImageTransformLive,
  PageRenderWorkerLive,
  SlackLive,
  Discord.Default,
  DiscordConnect.Default,
  JobSchedulingLive,
  LiveKit.Default,
);
const CallMinuteModelWorkerLive = CallMinuteModelLive.pipe(Layer.provide(WorkerDependenciesLive));
const CircleAgentCallCreatorWorkerLive = CircleAgentCallCreatorLive.pipe(
  Layer.provide(WorkerDependenciesLive),
);
const WarmupSenderWorkerLive = WarmupSenderLive.pipe(Layer.provide(MainLive));
const CallListenerLive = Layer.mergeAll(
  CallRoomSessions.Default,
  DeepgramLiveTranscriptionLive,
  CallLiveHooksLive.pipe(Layer.provide(WorkerDependenciesLive)),
  CallMinuteModelWorkerLive,
);
const VoiceLive = Layer.mergeAll(
  DeepgramBatchTranscriptionLive,
  SpeakerDiarizationLive,
  SpeakerEmbeddingLive,
  Persons.Default,
  Voiceprints.Default,
).pipe(Layer.provide(FetchHttpClient.layer));
const PersonsWorkerLive = Persons.Default.pipe(Layer.provide(MainLive));
const JobsLive = Layer.mergeAll(Layer.empty, ...allJobs).pipe(
  Layer.provide(CallListenerLive),
  Layer.provide(VoiceLive),
  Layer.provide(CircleAgentCallCreatorWorkerLive),
  Layer.provide(WarmupSenderWorkerLive),
  Layer.provide(
    CallSideEffectsLive.pipe(
      Layer.provideMerge(
        WorkerDependenciesLive.pipe(
          Layer.merge(
            BackfillRunnerLive.pipe(
              Layer.provide(Layer.merge(WorkerDependenciesLive, PersonsWorkerLive)),
            ),
          ),
        ),
      ),
    ),
  ),
);

const NotificationSchedulingLive = Layer.merge(
  NotificationRelevanceSchedulerLive,
  ActivitySummarySchedulingLive,
).pipe(Layer.provide(Layer.mergeAll(BackgroundJobs.Default, RedisClientService.Default)));
const NotificationsLive = NotificationsLiveHandler.pipe(
  Layer.provide(MainLive),
  Layer.provide(NotificationsOnWorker.Default),
  Layer.provide(NotificationSchedulingLive),
  Layer.provide(DmExtrasActivitySourcesLive.pipe(Layer.provide(MainLive))),
);

const ConnectWorkerLive = ConnectLive.pipe(
  Layer.provide(StructuringSchedulingLive),
  Layer.provide(
    Layer.mergeAll(MainLive, BackgroundJobs.Default, SlackLive, LivePrismaLayer, PersonsWorkerLive),
  ),
);

const AppDeliveryWorkerLive = AppDeliveryLive.pipe(
  Layer.provide(Layer.merge(MainLive, BackgroundJobs.Default)),
);

const RetoolRpcLive = Layer.mergeAll(
  RetoolRPCService.layer,
  ListWaitlist.layer,
  LetSomeoneIn.layer,
  SendYoureInEmail.layer,
  RevokeAccess.layer,
  ListInviteCodes.layer,
  CreateInviteCode.layer,
  UpdateInviteCode.layer,
  RevokeInviteCode.layer,
  ListApprovedDomains.layer,
  ApproveDomain.layer,
  RemoveApprovedDomain.layer,
  ListProspectCircles.layer,
  LinkProspectCircle.layer,
  UnlinkProspectCircle.layer,
  ListBackfills.layer,
  ListBackfillWorkspaces.layer,
  StartBackfillRun.layer,
  ListBackfillRuns.layer,
  GetBackfillRun.layer,
  ListBackfillRunItems.layer,
  ControlBackfillRun.layer,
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

const StuckAppInvocationSweepLive = Layer.effectDiscard(
  ExpireStuckAppInvocations.run({}, Option.none()).pipe(
    Effect.timeout(STARTUP_SWEEP_TIMEOUT),
    Effect.catchAllCause((cause) =>
      Effect.logWarning("Failed to expire stuck app invocations at startup", cause),
    ),
  ),
).pipe(Layer.provide(MainLive));

const UnsyncedRosterSweepLive = Layer.effectDiscard(
  ConnectChatRosterReconcile.run({ unsyncedOnly: true }, Option.none()).pipe(
    Effect.timeout(STARTUP_SWEEP_TIMEOUT),
    Effect.catchAllCause((cause) =>
      Effect.logWarning("Failed to sweep unsynced chat rosters at startup", cause),
    ),
  ),
).pipe(Layer.provide(Layer.merge(MainLive, JobSchedulingLive)));

const minimumLogLevel = process.env.IN_PLAYWRIGHT ? LogLevel.Warning : LogLevel.Trace;
const RuntimeConfigurationLive = Layer.effectDiscard(
  Effect.logInfo("Configured worker runtime", {
    agentMemoryProcessingEnabled: env.AGENT_MEMORY_PROCESSING_ENABLED,
    decisionProcessingEnabled: env.DECISION_PROCESSING_ENABLED,
  }).pipe(
    Effect.zipRight(
      Effect.flatMap(assetRuntimeStatus, (status) =>
        Effect.if(status.sharp && status.unpdf && status.rtcNode && status.pdfium, {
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
  ConnectWorkerLive,
  ConnectDiscordGatewayLive.pipe(Layer.provide(MainLive)),
  AppDeliveryWorkerLive,
  RetoolRpcLive.pipe(Layer.provide(RetoolRPCService.Default)),
  Http.pipe(Layer.provide([LivePrismaLayer, RedisClientService.Default])),
  RuntimeConfigurationLive,
  StuckGenerationSweepLive,
  StuckAppInvocationSweepLive,
  UnsyncedRosterSweepLive,
);

AllLive.pipe(
  Layer.launch,
  Logger.withMinimumLogLevel(minimumLogLevel),
  Effect.provide(Reactivity.layer),
  Effect.scoped,
  runWorkerMain,
);
