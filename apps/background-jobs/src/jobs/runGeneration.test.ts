import type { AgentSystemEventPayload } from "@reintersect/database";
import type { TranscriptRowsOptions } from "@reintersect/database/agentTranscript";
import type { Milestone } from "@reintersect/effect/schema";
import type { Context } from "effect";
import { OpenRouterClient } from "@effect/ai-openrouter";
import { RateLimiter } from "@effect/experimental";
import { Resource } from "@effect/opentelemetry";
import * as OtelTracer from "@effect/opentelemetry/Tracer";
import { FetchHttpClient, FileSystem, HttpClient, KeyValueStore } from "@effect/platform";
import { describe, expect, it } from "@effect/vitest";
import { createId } from "@paralleldrive/cuid2";
import { AgentMemory, MemoryRepositoryAccessAllowAll } from "@reintersect/agent-memory";
import { TestLayer as WorkerTestLayer } from "@reintersect/background-jobs/test";
import { ModelProvider, PrismaClientService, PrismaService } from "@reintersect/database";
import { transcriptRows } from "@reintersect/database/agentTranscript";
import {
  insertTranscriptRows,
  transcriptMessageData,
} from "@reintersect/database/agentTranscript/prisma";
import { createUlid } from "@reintersect/database/ulid";
import { OpenRouterModels } from "@reintersect/effect/ai";
import { HarnessAdapters } from "@reintersect/effect/ai/harness";
import { PublicRecapQueries, PublicRsvpQueries } from "@reintersect/effect/calls";
import {
  AgentEnvironmentEncryption,
  AppDomainResolver,
  AppInteractiveDeliveries,
  AppTokenIssuer,
  Composio,
  ComposioExecuteClient,
  ConnectedToolExecuteCatalog,
  ConnectorCatalogComposio,
  ConnectorResources,
  DecisionSourceMaterial,
  Drizzle,
  Firecrawl,
  GranolaClient,
  HostedRepositories,
  IntegrationBlockAssetStore,
  IntegrationBlockNotifier,
  IntegrationBlockUi,
  Integrations,
  LinkFetcher,
  MarketingService,
  McpAppClients,
  ReferenceDocumentText,
  ReintersectReferences,
  ResumableStreams,
  TypeSafe,
  VercelSandbox,
  WaitTokens,
  WebPageCrawlScheduler,
  WebPages,
  WebReferences,
  WorkspaceIntegrations,
} from "@reintersect/effect/services";
import {
  PosthogTest,
  RedisTestLayer,
  TestLayer as ServicesTestLayer,
} from "@reintersect/effect/test";
import { CircleChatFlag } from "@reintersect/zero/mutations";
import {
  ALL_HANDS_TEAM_ID,
  BRUNO_MEMBER_ID,
  createAllDbsLayer,
  REINTERSECT_ORG_ID,
} from "@reintersect/zero/test";
import { Effect, Exit, FiberId, Layer, Option } from "effect";
import { ActivitySummaryModel } from "#activity/summary/model";
import { EMPTY_AGENT_TURN_MEMORY_RECORD } from "#ai/tools/conversationContext";
import { scheduleSetupFailureReport } from "#circleAgent/runReport/schedule";
import {
  type CircleAgentRunReportPayload,
  CircleAgentRunReportScheduling,
} from "#circleAgent/runReport/types";
import { CardTaskModel } from "#circleChat/cards/model";
import { DormantCardSearch } from "#circleChat/load/retrieval";
import { AddJobError } from "#exports/errors/index";
import { CodingSandboxRuntime } from "#exports/services/codingSandboxRuntime";
import { HomeBriefModel } from "#home/briefModel";
import {
  memoryTurnCounters,
  RunGeneration,
  scheduleMemoryReinforcements,
} from "#jobs/runGeneration";
import { LONG_RUNNING_JOB_STALL_OPTIONS } from "#lib/jobs/index";
import { MemoryScheduling, type ScheduleMemoryReinforcementOptions } from "#memory/scheduling";
import { ChatNotificationsFlagCache } from "#notifications/circleChat/flag";
import { AgentReferenceScheduler } from "#services/agentReferenceScheduling";
import { CallDoItScheduling } from "#services/callDoItScheduling";
import { CodingEnvironmentVariables } from "#services/codingEnvironmentVariables";
import { CodingReviewSnapshots } from "#services/codingReviewSnapshots";
import { CodingRuntimeScheduling } from "#services/codingRuntimeScheduling";
import { CodingWorkspace } from "#services/codingWorkspace";
import { CodingWorkspaceAttachments } from "#services/codingWorkspaceAttachments";
import { CodingWorkspaceCache } from "#services/codingWorkspaceCache";
import { CodingWorkspaceMaterialize } from "#services/codingWorkspaceMaterialize";
import { CodingWorkspaceSetup } from "#services/codingWorkspaceSetup";
import { GithubCoding } from "#services/githubCoding";
import { HarnessBackupScheduling } from "#services/harnessBackupScheduling";
import { HarnessSessionBackup } from "#services/harnessSessionBackup";
import { HarnessSessions } from "#services/harnessSessions";
import { MarketingScheduling } from "#services/marketingScheduling";
import { PageRender } from "#services/pageRender";
import { PushReceiptsQueue } from "#services/pushReceiptsQueue";
import { QueuedMessageScheduling } from "#services/queuedMessageScheduling";
import { ReintersectSearch } from "#services/reintersectSearch/index";
import { SearchSyncScheduler } from "#services/searchSync";
import { StructuringExportStorage } from "#services/structuringExportStorage";
import { VideoMedia } from "#services/videoMedia";
import { StoryCollabClient } from "#stories/collab/client";
import { StoryScheduling } from "#stories/scheduling";
import { StoryTaskLogWriter } from "#stories/task/log";
import { memorySchedulingNoop } from "#testFixtures/memoryScheduling";

const CHAT_ID = "run-generation-conversation";
const STREAM_ID = "run-generation-stream";
const UNLOCK_ID = "run-generation-unlock";
const SYSTEM_EVENT_ID = "run-generation-system-event";
const EVENT_ID = "run-generation-event";
const MODEL_ID = "gpt-5.5";
const USED_AT_MILLIS = Date.UTC(2026, 8, 15, 12);

const WITHDRAWN_CHAT_ID = "run-generation-withdrawn-conversation";
const WITHDRAWN_STREAM_ID = "run-generation-withdrawn-stream";
const WITHDRAWN_UNLOCK_ID = "run-generation-withdrawn-unlock";
const WITHDRAWN_EVENT_ID = "run-generation-withdrawn-event";
const WITHDRAWN_ASSISTANT_MESSAGE_ID = createId();
const WITHDRAWN_QUEUED_MESSAGE_ID = createId();

const REDELIVERED_CHAT_ID = "run-generation-redelivered-conversation";
const REDELIVERED_STREAM_ID = "run-generation-redelivered-stream";
const REDELIVERED_UNLOCK_ID = "run-generation-redelivered-unlock";
const REDELIVERED_EVENT_ID = createUlid(Date.UTC(2026, 9, 3, 11));
const REDELIVERED_ASSISTANT_MESSAGE_ID = createId();

const CORRUPT_SUMMARY_DATA = { status: "pending" } satisfies AgentSystemEventPayload;

const SETTLED_CHAT_ID = "run-generation-settled-conversation";
const SETTLED_STREAM_ID = "run-generation-settled-stream";
const SETTLED_UNLOCK_ID = "run-generation-settled-unlock";
const SETTLED_TASK_ID = "run-generation-settled-task";

const PENDING_CHAT_ID = "run-generation-pending-conversation";
const PENDING_STREAM_ID = "run-generation-pending-stream";
const PENDING_UNLOCK_ID = "run-generation-pending-unlock";
const PENDING_TASK_ID = "run-generation-pending-task";

const HANDBACK_CHAT_ID = "run-generation-handback-conversation";
const HANDBACK_STREAM_ID = "run-generation-handback-stream";
const HANDBACK_UNLOCK_ID = "run-generation-handback-unlock";
const HANDBACK_TASK_ID = "run-generation-handback-task";
const HANDBACK_ROW_ID = "run-generation-handback-row";

const MISMATCH_CHAT_ID = "run-generation-mismatch-conversation";
const MISMATCH_STREAM_ID = "run-generation-mismatch-stream";
const MISMATCH_UNLOCK_ID = "run-generation-mismatch-unlock";
const MISMATCH_EVENT_ID = createUlid(Date.UTC(2026, 8, 30, 12));
const MISMATCH_USER_MESSAGE_ID = createId();

const SETUP_FAILED_CHAT_ID = "run-generation-setup-failed-conversation";
const SETUP_FAILED_STREAM_ID = "run-generation-setup-failed-stream";
const SETUP_FAILED_UNLOCK_ID = "run-generation-setup-failed-unlock";
const SETUP_FAILED_POST_ID = "run-generation-setup-failed-post";

const STOPPED_CHAT_ID = "run-generation-stopped-conversation";
const STOPPED_STREAM_ID = "run-generation-stopped-stream";
const STOPPED_POST_ID = "run-generation-stopped-post";

interface ActivationRecord {
  readonly milestone: Milestone;
  readonly userId: string;
}

const activations: ActivationRecord[] = [];
const reinforcements: ScheduleMemoryReinforcementOptions[] = [];
const queueDrains: string[] = [];
const runReports: CircleAgentRunReportPayload[] = [];

const SchedulingTestLayer = Layer.mergeAll(
  Layer.succeed(AgentReferenceScheduler, { scheduleBinding: () => Effect.void }),
  Layer.succeed(CallDoItScheduling, { scheduleRelay: () => Effect.void }),
  Layer.succeed(HarnessBackupScheduling, { scheduleBackup: () => Effect.void }),
  Layer.succeed(CodingRuntimeScheduling, {
    scheduleCommandWatch: () => Effect.void,
    deferSandboxStop: () => Effect.void,
    scheduleSandboxStop: () => Effect.void,
    scheduleCacheSave: () => Effect.void,
    scheduleReviewSnapshot: () => Effect.void,
    resumeCommandWatches: () => Effect.void,
    scheduleContinuations: () => Effect.void,
    scheduleRepositorySetup: () => Effect.void,
  }),
  Layer.succeed(QueuedMessageScheduling, {
    scheduleQueueDrain: (conversationId: string) =>
      Effect.sync(() => {
        queueDrains.push(conversationId);
      }),
    scheduleQueueDrainSafetyNet: () => Effect.void,
  }),
  Layer.succeed(MarketingScheduling, {
    scheduleActivation: (milestone: Milestone, userId: string) =>
      Effect.sync(() => {
        activations.push({ milestone, userId });
      }),
  }),
  Layer.succeed(MemoryScheduling, {
    ...memorySchedulingNoop,
    scheduleMemoryReinforcement: (options) =>
      Effect.sync(() => {
        reinforcements.push(options);
      }),
  }),
  Layer.succeed(CircleAgentRunReportScheduling, {
    scheduleRunReport: (payload) =>
      Effect.sync(() => {
        runReports.push(payload);
      }),
    scheduleRunReportAfterBusyThread: () => Effect.void,
  }),
  Layer.succeed(SearchSyncScheduler, {
    scheduleAgentConversationMessagesSync: () => Effect.void,
    scheduleAssetSync: () => Effect.void,
    scheduleCallTranscriptSync: () => Effect.void,
    schedulePostSync: () => Effect.void,
    schedulePostDecisionSync: () => Effect.void,
    scheduleMemorySync: () => Effect.void,
    scheduleMemoriesSync: () => Effect.void,
    scheduleLinkSync: () => Effect.void,
  }),
);

const unreached = <Identifier, Service>(tag: Context.Tag<Identifier, Service>) =>
  Layer.succeed(tag, {} as Service);

const UnreachedTestLayer = Layer.mergeAll(
  unreached(AgentEnvironmentEncryption),
  unreached(AppDomainResolver),
  unreached(AppInteractiveDeliveries),
  unreached(AppTokenIssuer),
  unreached(CodingEnvironmentVariables),
  unreached(CodingReviewSnapshots),
  unreached(CodingSandboxRuntime),
  unreached(CodingWorkspace),
  unreached(CodingWorkspaceAttachments),
  unreached(CodingWorkspaceCache),
  unreached(CodingWorkspaceSetup),
  unreached(Composio),
  unreached(ComposioExecuteClient),
  unreached(ConnectedToolExecuteCatalog),
  unreached(ConnectorCatalogComposio),
  unreached(ConnectorResources),
  unreached(DecisionSourceMaterial),
  unreached(Drizzle),
  unreached(FileSystem.FileSystem),
  unreached(GithubCoding),
  unreached(HarnessAdapters),
  unreached(HarnessSessionBackup),
  unreached(HarnessSessions),
  unreached(HostedRepositories),
  unreached(HttpClient.HttpClient),
  unreached(IntegrationBlockAssetStore),
  unreached(IntegrationBlockNotifier),
  unreached(IntegrationBlockUi),
  unreached(Integrations),
  unreached(KeyValueStore.KeyValueStore),
  unreached(MarketingService),
  unreached(McpAppClients),
  unreached(OpenRouterClient.OpenRouterClient),
  unreached(OtelTracer.OtelTracer),
  unreached(PageRender),
  unreached(PublicRecapQueries),
  unreached(PublicRsvpQueries),
  unreached(PushReceiptsQueue),
  unreached(RateLimiter.RateLimiter),
  unreached(ReintersectSearch),
  unreached(Resource.Resource),
  unreached(ResumableStreams),
  unreached(TypeSafe),
  unreached(VercelSandbox),
  unreached(VideoMedia),
  unreached(WaitTokens),
  unreached(WorkspaceIntegrations),
  unreached(Firecrawl),
  unreached(LinkFetcher),
  unreached(ReferenceDocumentText),
  unreached(ReintersectReferences),
  unreached(WebPageCrawlScheduler),
  unreached(WebPages),
  unreached(WebReferences),
  unreached(CircleChatFlag),
  unreached(DormantCardSearch),
  unreached(CardTaskModel),
  unreached(ChatNotificationsFlagCache),
  unreached(StructuringExportStorage),
  unreached(HomeBriefModel),
  unreached(ActivitySummaryModel),
  unreached(OpenRouterModels),
  unreached(StoryCollabClient),
  unreached(StoryScheduling),
  unreached(StoryTaskLogWriter),
);

const MaterializeTestLayer = Layer.succeed(
  CodingWorkspaceMaterialize,
  CodingWorkspaceMaterialize.make({ ensure: () => Effect.void }),
);

const MemoryTestLayer = Layer.mergeAll(
  Layer.succeed(AgentMemory, {} as never),
  MemoryRepositoryAccessAllowAll,
);

const testLayer = Layer.mergeAll(
  createAllDbsLayer({ seed: true }),
  GranolaClient.Default.pipe(Layer.provide(FetchHttpClient.layer)),
  ServicesTestLayer,
  WorkerTestLayer,
  SchedulingTestLayer,
  MemoryTestLayer,
  MaterializeTestLayer,
  UnreachedTestLayer,
);

const streamingTestLayer = Layer.mergeAll(
  testLayer,
  ResumableStreams.DefaultWithoutDependencies.pipe(Layer.provide(RedisTestLayer)),
);

const seedMismatchedConversation = Effect.gen(function* () {
  const db = yield* PrismaService;

  yield* db.memberAgentConversation.create({
    data: {
      id: MISMATCH_CHAT_ID,
      memberId: BRUNO_MEMBER_ID,
      organizationId: REINTERSECT_ORG_ID,
      title: "Codex conversation",
      purpose: "execute",
      conversationType: "codex",
      modelProvider: ModelProvider.OpenAICodex,
      modelId: MODEL_ID,
      state: {
        create: { generationRequestedAt: new Date(), generationRequestedById: BRUNO_MEMBER_ID },
      },
    },
  });
  yield* db.memberAgentConversationUserMessage.create({
    data: {
      id: MISMATCH_USER_MESSAGE_ID,
      conversationId: MISMATCH_CHAT_ID,
      authorId: BRUNO_MEMBER_ID,
      content: {
        type: "doc",
        content: [{ type: "paragraph", content: [{ type: "text", text: "Ship it" }] }],
      },
    },
  });
  yield* db.memberAgentConversationEvent.create({
    data: {
      id: MISMATCH_EVENT_ID,
      conversationId: MISMATCH_CHAT_ID,
      sortPath: MISMATCH_EVENT_ID,
      userMessageId: MISMATCH_USER_MESSAGE_ID,
    },
  });
});

const seedClaimableConversation = Effect.gen(function* () {
  const db = yield* PrismaService;

  yield* db.memberAgentConversation.create({
    data: {
      id: CHAT_ID,
      memberId: BRUNO_MEMBER_ID,
      organizationId: REINTERSECT_ORG_ID,
      title: "New Chat",
      modelProvider: ModelProvider.OpenAICodex,
      modelId: MODEL_ID,
      state: {
        create: { generationRequestedAt: new Date(), generationRequestedById: BRUNO_MEMBER_ID },
      },
    },
  });
  yield* db.memberAgentConversationSystemEvent.create({
    data: {
      id: SYSTEM_EVENT_ID,
      conversationId: CHAT_ID,
      kind: "summary",
      data: CORRUPT_SUMMARY_DATA,
    },
  });
  yield* db.memberAgentConversationEvent.create({
    data: {
      id: EVENT_ID,
      conversationId: CHAT_ID,
      sortPath: EVENT_ID,
      systemEventId: SYSTEM_EVENT_ID,
    },
  });
});

interface ExecuteSeedOptions {
  readonly chatId: string;
  readonly postId: string;
}

const textDoc = (text: string) => ({
  type: "doc",
  content: [{ type: "paragraph", content: [{ type: "text", text }] }],
});

const seedExecuteConversation = Effect.fn("runGeneration.test.seedExecute")(function* ({
  chatId,
  postId,
}: ExecuteSeedOptions) {
  const db = yield* PrismaService;

  yield* db.teamMessageBoardPost.create({
    data: {
      id: postId,
      teamId: ALL_HANDS_TEAM_ID,
      authorId: BRUNO_MEMBER_ID,
      title: textDoc("Stripe webhook retries"),
      content: textDoc("Webhooks fail whenever the API restarts."),
    },
  });
  yield* db.memberAgentConversation.create({
    data: {
      id: chatId,
      memberId: BRUNO_MEMBER_ID,
      organizationId: REINTERSECT_ORG_ID,
      title: "Execute: Stripe webhook retries",
      purpose: "execute",
      initiatedFromPostId: postId,
      modelProvider: ModelProvider.OpenAICodex,
      modelId: MODEL_ID,
      state: {
        create: { generationRequestedAt: new Date(), generationRequestedById: BRUNO_MEMBER_ID },
      },
    },
  });

  const systemEvent = yield* db.memberAgentConversationSystemEvent.create({
    data: { conversationId: chatId, kind: "summary", data: CORRUPT_SUMMARY_DATA },
  });

  yield* db.memberAgentConversationEvent.create({
    data: {
      id: `${chatId}-event`,
      conversationId: chatId,
      sortPath: `${chatId}-event`,
      systemEventId: systemEvent.id,
    },
  });
});

const seedWithdrawnConversation = Effect.gen(function* () {
  const db = yield* PrismaService;

  yield* db.memberAgentConversation.create({
    data: {
      id: WITHDRAWN_CHAT_ID,
      memberId: BRUNO_MEMBER_ID,
      organizationId: REINTERSECT_ORG_ID,
      title: "New Chat",
      modelProvider: ModelProvider.OpenAICodex,
      modelId: MODEL_ID,
    },
  });
  yield* db.memberAgentConversationQueuedMessage.create({
    data: {
      id: WITHDRAWN_QUEUED_MESSAGE_ID,
      conversationId: WITHDRAWN_CHAT_ID,
      authorId: BRUNO_MEMBER_ID,
      kind: "Queued",
      status: "Claimed",
      claimId: WITHDRAWN_STREAM_ID,
      claimedAt: new Date(),
      content: { type: "doc", content: [] },
      position: "a1",
    },
  });

  yield* db.memberAgentConversationAssistantMessage.create({
    data: {
      id: WITHDRAWN_ASSISTANT_MESSAGE_ID,
      conversationId: WITHDRAWN_CHAT_ID,
      triggeredById: BRUNO_MEMBER_ID,
      message: { id: WITHDRAWN_ASSISTANT_MESSAGE_ID, role: "assistant", parts: [] },
      modelProvider: ModelProvider.OpenAICodex,
      modelId: MODEL_ID,
    },
  });
  yield* db.memberAgentConversationEvent.create({
    data: {
      id: WITHDRAWN_EVENT_ID,
      conversationId: WITHDRAWN_CHAT_ID,
      sortPath: WITHDRAWN_EVENT_ID,
      assistantMessageId: WITHDRAWN_ASSISTANT_MESSAGE_ID,
    },
  });
});

const seedRedeliveredConversation = Effect.gen(function* () {
  const db = yield* PrismaService;
  const client = yield* PrismaClientService;

  const message = {
    id: REDELIVERED_ASSISTANT_MESSAGE_ID,
    parts: [
      { type: "step-start" },
      { type: "reasoning", state: "done", text: "**Planning**" },
      { type: "text", state: "done", text: "Built the review tab." },
    ],
  } satisfies TranscriptRowsOptions["message"];
  const parentEvent = { id: REDELIVERED_EVENT_ID, sortPath: REDELIVERED_EVENT_ID };
  const rows = transcriptRows({
    conversationId: REDELIVERED_CHAT_ID,
    parentEvent,
    message,
    settled: false,
  });

  yield* db.memberAgentConversation.create({
    data: {
      id: REDELIVERED_CHAT_ID,
      memberId: BRUNO_MEMBER_ID,
      organizationId: REINTERSECT_ORG_ID,
      title: "New Chat",
      modelProvider: ModelProvider.OpenAICodex,
      modelId: MODEL_ID,
    },
  });
  yield* db.memberAgentConversationAssistantMessage.create({
    data: {
      id: message.id,
      conversationId: REDELIVERED_CHAT_ID,
      triggeredById: BRUNO_MEMBER_ID,
      ...transcriptMessageData({ message, rows, seededAt: new Date() }),
      completedAt: null,
      modelProvider: ModelProvider.OpenAICodex,
      modelId: MODEL_ID,
    },
  });
  yield* db.memberAgentConversationEvent.create({
    data: { ...parentEvent, conversationId: REDELIVERED_CHAT_ID, assistantMessageId: message.id },
  });
  yield* Effect.promise(() => insertTranscriptRows({ tx: client, rows: [rows] }));

  return rows;
});

interface ContinuationSeedOptions {
  readonly chatId: string;
  readonly streamId: string;
  readonly taskId: string;
  readonly taskEventAfterReply: boolean;
  readonly queuedRowId?: string;
}

const seedContinuationConversation = Effect.fn("runGeneration.test.seedContinuation")(function* ({
  chatId,
  streamId,
  taskId,
  taskEventAfterReply,
  queuedRowId,
}: ContinuationSeedOptions) {
  const db = yield* PrismaService;
  const assistantMessageId = createId();
  const replySortPath = taskEventAfterReply ? `${chatId}-event-1` : `${chatId}-event-2`;
  const taskSortPath = taskEventAfterReply ? `${chatId}-event-2` : `${chatId}-event-1`;
  const generationRequestedAt = new Date();

  yield* db.memberAgentConversation.create({
    data: {
      id: chatId,
      memberId: BRUNO_MEMBER_ID,
      organizationId: REINTERSECT_ORG_ID,
      title: "New Chat",
      modelProvider: ModelProvider.OpenAICodex,
      modelId: MODEL_ID,
      state: { create: { generationRequestedAt, generationRequestedById: BRUNO_MEMBER_ID } },
    },
  });
  yield* db.memberAgentConversationAssistantMessage.create({
    data: {
      id: assistantMessageId,
      conversationId: chatId,
      triggeredById: BRUNO_MEMBER_ID,
      message: { id: assistantMessageId, role: "assistant", parts: [] },
      modelProvider: ModelProvider.OpenAICodex,
      modelId: MODEL_ID,
    },
  });
  yield* db.memberAgentConversationEvent.create({
    data: {
      id: `${chatId}-reply`,
      conversationId: chatId,
      sortPath: replySortPath,
      assistantMessageId,
    },
  });

  const systemEvent = yield* db.memberAgentConversationSystemEvent.create({
    data: {
      conversationId: chatId,
      kind: taskEventAfterReply ? "summary" : "agent-task-completed",
      data: taskEventAfterReply ? CORRUPT_SUMMARY_DATA : { summary: "Task finished.", taskId },
    },
  });
  yield* db.memberAgentConversationEvent.create({
    data: {
      id: `${chatId}-task-event`,
      conversationId: chatId,
      sortPath: taskSortPath,
      systemEventId: systemEvent.id,
    },
  });
  yield* db.memberAgentConversationTask.create({
    data: {
      id: taskId,
      conversationId: chatId,
      kind: "Command",
      description: "pnpm test",
      state: "Completed",
      initiatedByMemberId: BRUNO_MEMBER_ID,
      continuationState: "Claimed",
      continuationClaimId: streamId,
      continuationClaimedAt: new Date(),
      startedAt: new Date(),
      finishedAt: new Date(),
    },
  });

  yield* Effect.transposeMapOption(Option.fromNullable(queuedRowId), (rowId) =>
    db.memberAgentConversationQueuedMessage.create({
      data: {
        id: rowId,
        conversationId: chatId,
        authorId: BRUNO_MEMBER_ID,
        kind: "Queued",
        status: "Pending",
        content: { type: "doc", content: [] },
        position: "a1",
      },
    }),
  );

  return { generationRequestedAt };
});

describe("memoryTurnCounters", () => {
  it("counts every memory the turn injected, searched, and wrote", () => {
    expect(
      memoryTurnCounters({
        injectedIds: ["memory-1", "memory-2", "memory-3"],
        searchedIds: ["memory-4", "memory-5"],
        rememberedIds: ["memory-6"],
        extras: { contradiction: true, lastTime: false, peopleCount: 2 },
      }),
    ).toStrictEqual({
      memory_injected_count: 3,
      memory_searched_count: 2,
      memory_remembered_count: 1,
      memory_contradiction: true,
      memory_last_time: false,
      memory_people_count: 2,
    });
  });

  it("reports zeros for a turn that touched no memory", () => {
    expect(memoryTurnCounters(EMPTY_AGENT_TURN_MEMORY_RECORD)).toStrictEqual({
      memory_injected_count: 0,
      memory_searched_count: 0,
      memory_remembered_count: 0,
      memory_contradiction: false,
      memory_last_time: false,
      memory_people_count: 0,
    });
  });
});

describe("scheduleMemoryReinforcements", () => {
  it.effect("schedules one job per reason the turn claimed", () =>
    Effect.gen(function* () {
      reinforcements.length = 0;

      const reinforced = yield* scheduleMemoryReinforcements({
        chatId: CHAT_ID,
        organizationId: REINTERSECT_ORG_ID,
        record: {
          injectedIds: ["memory-1", "memory-2"],
          searchedIds: ["memory-2", "memory-3"],
          rememberedIds: [],
          extras: EMPTY_AGENT_TURN_MEMORY_RECORD.extras,
        },
        streamId: STREAM_ID,
        usedAtMillis: USED_AT_MILLIS,
      });

      expect(reinforced).toBe(3);
      expect(reinforcements).toStrictEqual([
        {
          memoryIds: ["memory-1", "memory-2"],
          organizationId: REINTERSECT_ORG_ID,
          reason: "injected",
          streamId: STREAM_ID,
          usedAtMillis: USED_AT_MILLIS,
        },
        {
          memoryIds: ["memory-3"],
          organizationId: REINTERSECT_ORG_ID,
          reason: "searched",
          streamId: STREAM_ID,
          usedAtMillis: USED_AT_MILLIS,
        },
      ]);
    }).pipe(Effect.provide(SchedulingTestLayer)),
  );

  it.effect("schedules nothing for a turn that read no memory", () =>
    Effect.gen(function* () {
      reinforcements.length = 0;

      const reinforced = yield* scheduleMemoryReinforcements({
        chatId: CHAT_ID,
        organizationId: REINTERSECT_ORG_ID,
        record: EMPTY_AGENT_TURN_MEMORY_RECORD,
        streamId: STREAM_ID,
        usedAtMillis: USED_AT_MILLIS,
      });

      expect(reinforced).toBe(0);
      expect(reinforcements).toStrictEqual([]);
    }).pipe(Effect.provide(SchedulingTestLayer)),
  );

  it.effect("counts nothing and keeps a failed enqueue out of the turn's result", () =>
    Effect.gen(function* () {
      const exit = yield* Effect.exit(
        scheduleMemoryReinforcements({
          chatId: CHAT_ID,
          organizationId: REINTERSECT_ORG_ID,
          record: {
            injectedIds: ["memory-1"],
            searchedIds: [],
            rememberedIds: [],
            extras: EMPTY_AGENT_TURN_MEMORY_RECORD.extras,
          },
          streamId: STREAM_ID,
          usedAtMillis: USED_AT_MILLIS,
        }),
      );

      expect(exit).toStrictEqual(Exit.succeed(0));
    }).pipe(
      Effect.provide(
        Layer.succeed(MemoryScheduling, {
          ...memorySchedulingNoop,
          scheduleMemoryReinforcement: () =>
            new AddJobError({ jobId: "reinforce-memories", originalError: Option.none() }),
        }),
      ),
    ),
  );
});

describe("RunGeneration", () => {
  it("stays on the long-running stall class so the heartbeat reaper keeps the recovery", () => {
    expect(RunGeneration.workerOptions).toMatchObject(LONG_RUNNING_JOB_STALL_OPTIONS);
    expect(RunGeneration.workerOptions.maxStalledCount).toBe(1);
  });

  it.live(
    "releases the claimed stream id when loading the conversation fails after the claim",
    () =>
      Effect.gen(function* () {
        const db = yield* PrismaService;

        yield* seedClaimableConversation;

        const exit = yield* RunGeneration.run(
          {
            memberId: BRUNO_MEMBER_ID,
            chatId: CHAT_ID,
            conversationType: "reintersect",
            modelProvider: ModelProvider.OpenAICodex,
            modelId: MODEL_ID,
            streamId: STREAM_ID,
            unlockId: UNLOCK_ID,
          },
          Option.none(),
        ).pipe(Effect.exit);

        expect(Exit.isFailure(exit)).toBe(true);

        const conversation = yield* db.memberAgentConversation.findUniqueOrThrow({
          where: { id: CHAT_ID },
          include: { state: true },
        });

        expect(conversation.state?.ongoingStreamId).toBeNull();
        expect(conversation.state?.generationRequestedAt).toBeNull();
        expect(conversation.state?.hasError).toBe(true);
        expect(conversation.state?.queuePausedAt).not.toBeNull();
        expect(conversation.lastRespondedAt).toBeNull();
        expect(conversation.lastRespondedById).toBeNull();
        expect(conversation.lastMessageAt.getTime()).toBeGreaterThanOrEqual(
          conversation.createdAt.getTime(),
        );

        expect(activations).toEqual([]);
      }).pipe(Effect.provide(testLayer)),
    { timeout: 60_000 },
  );

  it.live(
    "schedules a failed run report when an execute run from a conversation fails during setup",
    () =>
      Effect.gen(function* () {
        const db = yield* PrismaService;

        runReports.length = 0;

        yield* seedExecuteConversation({
          chatId: SETUP_FAILED_CHAT_ID,
          postId: SETUP_FAILED_POST_ID,
        });

        const exit = yield* RunGeneration.run(
          {
            memberId: BRUNO_MEMBER_ID,
            chatId: SETUP_FAILED_CHAT_ID,
            conversationType: "reintersect",
            modelProvider: ModelProvider.OpenAICodex,
            modelId: MODEL_ID,
            streamId: SETUP_FAILED_STREAM_ID,
            unlockId: SETUP_FAILED_UNLOCK_ID,
          },
          Option.none(),
        ).pipe(Effect.exit);

        expect(Exit.isFailure(exit)).toBe(true);

        const conversation = yield* db.memberAgentConversation.findUniqueOrThrow({
          where: { id: SETUP_FAILED_CHAT_ID },
          include: { state: true },
        });

        expect(conversation.lastRespondedAt).toBeNull();
        expect(conversation.state?.hasError).toBe(true);
        expect(runReports).toStrictEqual([
          {
            runId: SETUP_FAILED_CHAT_ID,
            streamId: SETUP_FAILED_STREAM_ID,
            postId: SETUP_FAILED_POST_ID,
            failed: true,
          },
        ]);
      }).pipe(Effect.provide(testLayer)),
    { timeout: 60_000 },
  );

  it.live(
    "schedules no run report when a person stops an execute run during setup",
    () =>
      Effect.gen(function* () {
        runReports.length = 0;

        yield* seedExecuteConversation({ chatId: STOPPED_CHAT_ID, postId: STOPPED_POST_ID });
        yield* scheduleSetupFailureReport({
          runId: STOPPED_CHAT_ID,
          streamId: STOPPED_STREAM_ID,
          exit: Exit.interrupt(FiberId.none),
        });

        expect(runReports).toStrictEqual([]);

        yield* scheduleSetupFailureReport({
          runId: STOPPED_CHAT_ID,
          streamId: STOPPED_STREAM_ID,
          exit: Exit.die("the prompt failed to compile"),
        });

        expect(runReports).toStrictEqual([
          {
            runId: STOPPED_CHAT_ID,
            streamId: STOPPED_STREAM_ID,
            postId: STOPPED_POST_ID,
            failed: true,
          },
        ]);
      }).pipe(Effect.provide(testLayer)),
    { timeout: 60_000 },
  );

  it.live(
    "consumes a continuation whose tasks precede the last assistant message without generating",
    () =>
      Effect.gen(function* () {
        const db = yield* PrismaService;

        const { generationRequestedAt } = yield* seedContinuationConversation({
          chatId: SETTLED_CHAT_ID,
          streamId: SETTLED_STREAM_ID,
          taskId: SETTLED_TASK_ID,
          taskEventAfterReply: false,
        });

        const exit = yield* RunGeneration.run(
          {
            memberId: BRUNO_MEMBER_ID,
            chatId: SETTLED_CHAT_ID,
            conversationType: "reintersect",
            continuationTaskIds: [SETTLED_TASK_ID],
            continuationRequestedAt: generationRequestedAt,
            modelProvider: ModelProvider.OpenAICodex,
            modelId: MODEL_ID,
            streamId: SETTLED_STREAM_ID,
            unlockId: SETTLED_UNLOCK_ID,
          },
          Option.none(),
        ).pipe(Effect.exit);

        expect(Exit.isSuccess(exit)).toBe(true);

        const task = yield* db.memberAgentConversationTask.findUniqueOrThrow({
          where: { id: SETTLED_TASK_ID },
        });
        const state = yield* db.memberAgentConversationState.findUniqueOrThrow({
          where: { id: SETTLED_CHAT_ID },
        });

        expect(task.continuationState).toBe("Consumed");
        expect(state.generationRequestedAt).toBeNull();
        expect(state.generationRequestedById).toBeNull();
        expect(state.ongoingStreamId).toBeNull();
      }).pipe(Effect.provide(testLayer)),
    { timeout: 60_000 },
  );

  it.live(
    "hands the queue back to the drain when it consumes a continuation without generating",
    () =>
      Effect.gen(function* () {
        const db = yield* PrismaService;

        queueDrains.length = 0;

        const { generationRequestedAt } = yield* seedContinuationConversation({
          chatId: HANDBACK_CHAT_ID,
          streamId: HANDBACK_STREAM_ID,
          taskId: HANDBACK_TASK_ID,
          taskEventAfterReply: false,
          queuedRowId: HANDBACK_ROW_ID,
        });

        const exit = yield* RunGeneration.run(
          {
            memberId: BRUNO_MEMBER_ID,
            chatId: HANDBACK_CHAT_ID,
            conversationType: "reintersect",
            continuationTaskIds: [HANDBACK_TASK_ID],
            continuationRequestedAt: generationRequestedAt,
            modelProvider: ModelProvider.OpenAICodex,
            modelId: MODEL_ID,
            streamId: HANDBACK_STREAM_ID,
            unlockId: HANDBACK_UNLOCK_ID,
          },
          Option.none(),
        ).pipe(Effect.exit);

        expect(Exit.isSuccess(exit)).toBe(true);
        expect(queueDrains).toContain(HANDBACK_CHAT_ID);

        const queued = yield* db.memberAgentConversationQueuedMessage.findUniqueOrThrow({
          where: { id: HANDBACK_ROW_ID },
        });

        expect(queued.status).toBe("Pending");
      }).pipe(Effect.provide(testLayer)),
    { timeout: 60_000 },
  );

  it.live(
    "generates when a task event is newer than the last assistant message",
    () =>
      Effect.gen(function* () {
        const db = yield* PrismaService;

        yield* seedContinuationConversation({
          chatId: PENDING_CHAT_ID,
          streamId: PENDING_STREAM_ID,
          taskId: PENDING_TASK_ID,
          taskEventAfterReply: true,
        });

        const exit = yield* RunGeneration.run(
          {
            memberId: BRUNO_MEMBER_ID,
            chatId: PENDING_CHAT_ID,
            conversationType: "reintersect",
            continuationTaskIds: [PENDING_TASK_ID],
            modelProvider: ModelProvider.OpenAICodex,
            modelId: MODEL_ID,
            streamId: PENDING_STREAM_ID,
            unlockId: PENDING_UNLOCK_ID,
          },
          Option.none(),
        ).pipe(Effect.exit);

        expect(Exit.isFailure(exit)).toBe(true);

        const task = yield* db.memberAgentConversationTask.findUniqueOrThrow({
          where: { id: PENDING_TASK_ID },
        });

        expect(task.continuationState).toBe("Pending");
      }).pipe(Effect.provide(testLayer)),
    { timeout: 60_000 },
  );

  it.live(
    "abandons a generation whose request was withdrawn before the job started",
    () =>
      Effect.gen(function* () {
        const db = yield* PrismaService;

        queueDrains.length = 0;

        yield* seedWithdrawnConversation;

        const seeded = yield* db.memberAgentConversation.findUniqueOrThrow({
          where: { id: WITHDRAWN_CHAT_ID },
          select: { updatedAt: true, lastMessageAt: true },
        });
        const exit = yield* RunGeneration.run(
          {
            memberId: BRUNO_MEMBER_ID,
            chatId: WITHDRAWN_CHAT_ID,
            conversationType: "reintersect",
            modelProvider: ModelProvider.OpenAICodex,
            modelId: MODEL_ID,
            streamId: WITHDRAWN_STREAM_ID,
            unlockId: WITHDRAWN_UNLOCK_ID,
            assistantMessageId: WITHDRAWN_ASSISTANT_MESSAGE_ID,
            queuedMessageId: WITHDRAWN_QUEUED_MESSAGE_ID,
          },
          Option.none(),
        ).pipe(Effect.exit);

        expect(Exit.isSuccess(exit)).toBe(true);

        const conversation = yield* db.memberAgentConversation.findUniqueOrThrow({
          where: { id: WITHDRAWN_CHAT_ID },
          include: { state: true },
        });

        expect(conversation.state?.ongoingStreamId ?? null).toBeNull();
        expect(conversation.state?.generationRequestedAt ?? null).toBeNull();
        expect(conversation.state?.hasError ?? false).toBe(false);
        expect(conversation.updatedAt).toStrictEqual(seeded.updatedAt);
        expect(conversation.lastMessageAt).toStrictEqual(seeded.lastMessageAt);

        const assistantMessage = yield* db.memberAgentConversationAssistantMessage.findUnique({
          where: { id: WITHDRAWN_ASSISTANT_MESSAGE_ID },
        });
        const event = yield* db.memberAgentConversationEvent.findUnique({
          where: { id: WITHDRAWN_EVENT_ID },
        });

        expect(assistantMessage).toBeNull();
        expect(event).toBeNull();

        const queued = yield* db.memberAgentConversationQueuedMessage.findUniqueOrThrow({
          where: { id: WITHDRAWN_QUEUED_MESSAGE_ID },
        });

        expect(queued.status).toBe("Pending");
        expect(queued.claimId).toBeNull();
        expect(queueDrains).toContain(WITHDRAWN_CHAT_ID);

        expect(activations).toEqual([]);
      }).pipe(Effect.provide(testLayer)),
    { timeout: 60_000 },
  );

  it.live(
    "keeps a reply that already holds transcript when its withdrawn generation job is redelivered",
    () =>
      Effect.gen(function* () {
        const db = yield* PrismaService;

        const rows = yield* seedRedeliveredConversation;

        const exit = yield* RunGeneration.run(
          {
            memberId: BRUNO_MEMBER_ID,
            chatId: REDELIVERED_CHAT_ID,
            conversationType: "reintersect",
            modelProvider: ModelProvider.OpenAICodex,
            modelId: MODEL_ID,
            streamId: REDELIVERED_STREAM_ID,
            unlockId: REDELIVERED_UNLOCK_ID,
            assistantMessageId: REDELIVERED_ASSISTANT_MESSAGE_ID,
          },
          Option.none(),
        ).pipe(Effect.exit);

        expect(Exit.isSuccess(exit)).toBe(true);

        const assistantMessage = yield* db.memberAgentConversationAssistantMessage.findUnique({
          where: { id: REDELIVERED_ASSISTANT_MESSAGE_ID },
          select: { persistedParts: true },
        });
        const event = yield* db.memberAgentConversationEvent.findUnique({
          where: { id: REDELIVERED_EVENT_ID },
          select: { assistantMessageId: true },
        });
        const items = yield* db.memberAgentConversationAssistantItem.count({
          where: { assistantMessageId: REDELIVERED_ASSISTANT_MESSAGE_ID },
        });
        const segments = yield* db.memberAgentConversationAssistantSegment.count({
          where: { assistantMessageId: REDELIVERED_ASSISTANT_MESSAGE_ID },
        });

        expect(rows.items.length).toBeGreaterThan(0);
        expect(assistantMessage).toStrictEqual({ persistedParts: rows.message.persistedParts });
        expect(event).toStrictEqual({ assistantMessageId: REDELIVERED_ASSISTANT_MESSAGE_ID });
        expect(items).toBe(rows.items.length);
        expect(segments).toBe(rows.segments.length);
      }).pipe(Effect.provide(testLayer)),
    { timeout: 60_000 },
  );

  it.live(
    "runs neither agent and ends with the internal card when the queued agent is not the conversation's",
    () =>
      Effect.gen(function* () {
        const db = yield* PrismaService;
        const posthog = yield* PosthogTest;

        yield* seedMismatchedConversation;

        const exit = yield* RunGeneration.run(
          {
            memberId: BRUNO_MEMBER_ID,
            chatId: MISMATCH_CHAT_ID,
            conversationType: "reintersect",
            modelProvider: ModelProvider.OpenAICodex,
            modelId: MODEL_ID,
            streamId: MISMATCH_STREAM_ID,
            unlockId: MISMATCH_UNLOCK_ID,
          },
          Option.none(),
        ).pipe(Effect.exit);

        expect(Exit.isSuccess(exit)).toBe(true);

        const replies = yield* db.memberAgentConversationAssistantMessage.findMany({
          where: { conversationId: MISMATCH_CHAT_ID },
          select: { id: true },
        });
        const errors = yield* db.memberAgentConversationAssistantSegment.findMany({
          where: { conversationId: MISMATCH_CHAT_ID, kind: "error" },
          select: { assistantMessageId: true, part: true },
        });
        const session = yield* db.memberAgentConversationHarnessSession.findUnique({
          where: { conversationId: MISMATCH_CHAT_ID },
        });
        const turnEvents = (yield* posthog.getCapturedEvents).filter(
          ({ event, properties }) =>
            properties?.conversation_id === MISMATCH_CHAT_ID &&
            (event.startsWith("agent_turn_") || event === "agent_task_outcome_recorded"),
        );
        const failed = turnEvents.find(({ event }) => event === "agent_turn_failed");

        expect(replies).toHaveLength(1);
        expect(errors).toMatchObject([
          {
            assistantMessageId: replies[0]?.id,
            part: { type: "data-agentError", data: { kind: "internal", phase: "failed" } },
          },
        ]);
        expect(session).toBeNull();
        expect(failed?.properties).toMatchObject({ outcome: "provider_error" });
        expect(turnEvents.map(({ event, properties }) => [event, properties?.agent_kind])).toEqual([
          ["agent_turn_started", "codex"],
          ["agent_turn_failed", "codex"],
          ["agent_task_outcome_recorded", "codex"],
        ]);
      }).pipe(Effect.provide(streamingTestLayer)),
    { timeout: 60_000 },
  );
});
