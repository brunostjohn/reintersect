import type { AgentSystemEventPayload } from "@reintersect/database";
import type { Milestone } from "@reintersect/effect/schema";
import type { Context } from "effect";
import { OpenRouterClient } from "@effect/ai-openrouter";
import { Resource } from "@effect/opentelemetry";
import * as OtelTracer from "@effect/opentelemetry/Tracer";
import { FileSystem, KeyValueStore } from "@effect/platform";
import { describe, expect, it } from "@effect/vitest";
import { createId } from "@paralleldrive/cuid2";
import { AgentMemory, MemoryRepositoryAccessAllowAll } from "@reintersect/agent-memory";
import { TestLayer as WorkerTestLayer } from "@reintersect/background-jobs/test";
import { ModelProvider, PrismaService } from "@reintersect/database";
import {
  AgentEnvironmentEncryption,
  Composio,
  Drizzle,
  Integrations,
  MarketingService,
  ResumableStreams,
  VercelSandbox,
  WaitTokens,
  WorkspaceIntegrations,
} from "@reintersect/effect/services";
import { TestLayer as ServicesTestLayer } from "@reintersect/effect/test";
import { BRUNO_MEMBER_ID, createAllDbsLayer, REINTERSECT_ORG_ID } from "@reintersect/zero/test";
import { Effect, Exit, Layer, Option } from "effect";
import { EMPTY_AGENT_TURN_MEMORY_RECORD } from "#ai/tools/conversationContext";
import { AddJobError } from "#exports/errors/index";
import { CodingSandboxRuntime } from "#exports/services/codingSandboxRuntime";
import {
  memoryTurnCounters,
  RunGeneration,
  scheduleMemoryReinforcements,
} from "#jobs/runGeneration";
import { MemoryScheduling, type ScheduleMemoryReinforcementOptions } from "#memory/scheduling";
import { CodingEnvironmentVariables } from "#services/codingEnvironmentVariables";
import { CodingRuntimeScheduling } from "#services/codingRuntimeScheduling";
import { CodingWorkspace } from "#services/codingWorkspace";
import { CodingWorkspaceAttachments } from "#services/codingWorkspaceAttachments";
import { CodingWorkspaceCache } from "#services/codingWorkspaceCache";
import { CodingWorkspaceSetup } from "#services/codingWorkspaceSetup";
import { GithubCoding } from "#services/githubCoding";
import { MarketingScheduling } from "#services/marketingScheduling";
import { QueuedMessageScheduling } from "#services/queuedMessageScheduling";
import { ReintersectSearch } from "#services/reintersectSearch/index";
import { SearchSyncScheduler } from "#services/searchSync";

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

const CORRUPT_SUMMARY_DATA = { status: "pending" } satisfies AgentSystemEventPayload;

interface ActivationRecord {
  readonly milestone: Milestone;
  readonly userId: string;
}

const activations: ActivationRecord[] = [];
const reinforcements: ScheduleMemoryReinforcementOptions[] = [];

const SchedulingTestLayer = Layer.mergeAll(
  Layer.succeed(CodingRuntimeScheduling, {
    scheduleCommandWatch: () => Effect.void,
    deferSandboxStop: () => Effect.void,
    scheduleSandboxStop: () => Effect.void,
    scheduleCacheSave: () => Effect.void,
    resumeCommandWatches: () => Effect.void,
    scheduleContinuation: () => Effect.void,
    schedulePendingContinuations: () => Effect.void,
  }),
  Layer.succeed(QueuedMessageScheduling, {
    scheduleQueueDrain: () => Effect.void,
  }),
  Layer.succeed(MarketingScheduling, {
    scheduleActivation: (milestone: Milestone, userId: string) =>
      Effect.sync(() => {
        activations.push({ milestone, userId });
      }),
  }),
  Layer.succeed(MemoryScheduling, {
    scheduleConversationExtraction: () => Effect.void,
    rescheduleConversationExtraction: () => Effect.void,
    scheduleProfileRefresh: () => Effect.void,
    scheduleDecisionMirror: () => Effect.void,
    schedulePostExtraction: () => Effect.void,
    scheduleBackfill: () => Effect.void,
    scheduleMemoryReinforcement: (options) =>
      Effect.sync(() => {
        reinforcements.push(options);
      }),
  }),
  Layer.succeed(SearchSyncScheduler, {
    schedulePostSync: () => Effect.void,
    schedulePostDecisionSync: () => Effect.void,
    scheduleMemorySync: () => Effect.void,
  }),
);

const unreached = <Identifier, Service>(tag: Context.Tag<Identifier, Service>) =>
  Layer.succeed(tag, {} as Service);

const UnreachedTestLayer = Layer.mergeAll(
  unreached(AgentEnvironmentEncryption),
  unreached(CodingEnvironmentVariables),
  unreached(CodingSandboxRuntime),
  unreached(CodingWorkspace),
  unreached(CodingWorkspaceAttachments),
  unreached(CodingWorkspaceCache),
  unreached(CodingWorkspaceSetup),
  unreached(Composio),
  unreached(Drizzle),
  unreached(FileSystem.FileSystem),
  unreached(GithubCoding),
  unreached(Integrations),
  unreached(KeyValueStore.KeyValueStore),
  unreached(MarketingService),
  unreached(OpenRouterClient.OpenRouterClient),
  unreached(OtelTracer.OtelTracer),
  unreached(ReintersectSearch),
  unreached(Resource.Resource),
  unreached(ResumableStreams),
  unreached(VercelSandbox),
  unreached(WaitTokens),
  unreached(WorkspaceIntegrations),
);

const MemoryTestLayer = Layer.mergeAll(
  Layer.succeed(AgentMemory, {} as never),
  MemoryRepositoryAccessAllowAll,
);

const testLayer = Layer.mergeAll(
  createAllDbsLayer({ seed: true }),
  ServicesTestLayer,
  WorkerTestLayer,
  SchedulingTestLayer,
  MemoryTestLayer,
  UnreachedTestLayer,
);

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
      generationRequestedAt: new Date(),
      generationRequestedById: BRUNO_MEMBER_ID,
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

describe("memoryTurnCounters", () => {
  it("counts every memory the turn injected, searched, and wrote", () => {
    expect(
      memoryTurnCounters({
        injectedIds: ["memory-1", "memory-2", "memory-3"],
        searchedIds: ["memory-4", "memory-5"],
        rememberedIds: ["memory-6"],
      }),
    ).toStrictEqual({
      memory_injected_count: 3,
      memory_searched_count: 2,
      memory_remembered_count: 1,
    });
  });

  it("reports zeros for a turn that touched no memory", () => {
    expect(memoryTurnCounters(EMPTY_AGENT_TURN_MEMORY_RECORD)).toStrictEqual({
      memory_injected_count: 0,
      memory_searched_count: 0,
      memory_remembered_count: 0,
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
          record: { injectedIds: ["memory-1"], searchedIds: [], rememberedIds: [] },
          streamId: STREAM_ID,
          usedAtMillis: USED_AT_MILLIS,
        }),
      );

      expect(exit).toStrictEqual(Exit.succeed(0));
    }).pipe(
      Effect.provide(
        Layer.succeed(MemoryScheduling, {
          scheduleConversationExtraction: () => Effect.void,
          rescheduleConversationExtraction: () => Effect.void,
          scheduleProfileRefresh: () => Effect.void,
          scheduleDecisionMirror: () => Effect.void,
          schedulePostExtraction: () => Effect.void,
          scheduleBackfill: () => Effect.void,
          scheduleMemoryReinforcement: () =>
            new AddJobError({ jobId: "reinforce-memories", originalError: Option.none() }),
        }),
      ),
    ),
  );
});

describe("RunGeneration", () => {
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
        });

        expect(conversation.ongoingStreamId).toBeNull();
        expect(conversation.generationRequestedAt).toBeNull();
        expect(conversation.hasError).toBe(true);
        expect(conversation.queuePausedAt).not.toBeNull();
        expect(conversation.lastRespondedAt).toBeNull();
        expect(conversation.lastRespondedById).toBeNull();

        expect(activations).toEqual([]);
      }).pipe(Effect.provide(testLayer)),
    { timeout: 60_000 },
  );

  it.live(
    "abandons a generation whose request was withdrawn before the job started",
    () =>
      Effect.gen(function* () {
        const db = yield* PrismaService;

        yield* seedWithdrawnConversation;

        const exit = yield* RunGeneration.run(
          {
            memberId: BRUNO_MEMBER_ID,
            chatId: WITHDRAWN_CHAT_ID,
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
        });

        expect(conversation.ongoingStreamId).toBeNull();
        expect(conversation.generationRequestedAt).toBeNull();
        expect(conversation.hasError).toBe(false);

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

        expect(activations).toEqual([]);
      }).pipe(Effect.provide(testLayer)),
    { timeout: 60_000 },
  );
});
