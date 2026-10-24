import type { ScheduleChatImportMemoryOptions } from "#memory/scheduling";
import { AiError } from "@effect/ai";
import { OpenRouterClient } from "@effect/ai-openrouter";
import { FetchHttpClient } from "@effect/platform";
import { describe, expect, it } from "@effect/vitest";
import { AgentMemory, MemoryRepositoryAccessAllowAll } from "@reintersect/agent-memory";
import { PrismaConnectionError, PrismaService } from "@reintersect/database";
import { Prisma } from "@reintersect/database/generatedClient";
import {
  AiObservabilityDisabled,
  RedisKeyValueStoreLayer,
  WebPages,
} from "@reintersect/effect/services";
import { MeilisearchTestLayer, PosthogTest, RedisTestLayer } from "@reintersect/effect/test";
import {
  BRUNO_MEMBER_ID,
  BRUNO_TEAM_ID,
  createAllDbsLayer,
  REINTERSECT_ORG_ID,
} from "@reintersect/zero/test";
import { Effect, Exit, Layer, Option, Redacted, Ref } from "effect";
import { vi } from "vitest";
import {
  CHAT_IMPORT_MEMORY_MIN_MESSAGES,
  CHAT_IMPORT_MEMORY_UNITS_PER_JOB,
} from "#chatImport/constants";
import { ChatImportSchedulingRecorder, ChatImportSchedulingTest } from "#chatImport/scheduling";
import { AddJobError } from "#exports/errors/index";
import { SeedChatImportMemory } from "#jobs/seedChatImportMemory";
import { MemoryScheduling } from "#memory/scheduling";
import { SearchSyncScheduler } from "#services/searchSync";
import {
  SLACK_MEMORY_IMPORT_ID,
  seedSlackMemoryArchive,
  seedSlackMemoryChannels,
} from "#testFixtures/chatArchiveMemory";
import { memorySchedulingNoop } from "#testFixtures/memoryScheduling";
import { TypeSafeUnconfiguredTestLayer } from "#testFixtures/typeSafe";

const modelMocks = vi.hoisted(() => ({
  calls: 0,
  failures: [] as Array<unknown>,
  models: [] as Array<string | undefined>,
  privacyModes: [] as Array<boolean>,
  scope: { kind: "circle", circleHandle: "c1" } as Readonly<Record<string, string>>,
}));

vi.mock("#memory/model", async (importOriginal) => {
  const actual = await importOriginal<typeof import("#memory/model")>();
  const { Effect: EffectRuntime, FiberRef: FiberRefRuntime } = await import("effect");
  const { AiPrivacyMode } = await import("@reintersect/effect/services");

  const TEXTS = [
    "The Lisbon offsite happens in the second week of November 2026.",
    "Bruno freezes database migrations the night before the staging cluster move.",
    "The staging database moves to the new cluster on a Friday.",
  ];

  const openRouterCall = {
    call: "initial" as const,
    route: "openrouter" as const,
    provider: "OpenRouter" as const,
    model: "test-memory-model",
    promptVersion: "test-prompt",
    reasoningEffort: "low" as const,
    usage: {
      inputTokens: 0,
      outputTokens: 0,
      reasoningTokens: 0,
      cacheReadInputTokens: 0,
      cacheCreationInputTokens: 0,
      cacheReportingExclusive: false,
    },
    costUsd: null,
    durationMs: 0,
    fallbackReason: undefined,
  };

  return {
    ...actual,
    extractMemories: ({ route }: { route: { readonly model?: string } }) =>
      EffectRuntime.flatMap(FiberRefRuntime.get(AiPrivacyMode), (privacyMode) => {
        modelMocks.privacyModes.push(privacyMode);

        return modelMocks.failures.length > 0
          ? EffectRuntime.fail(modelMocks.failures.shift())
          : EffectRuntime.sync(() => {
              const text = TEXTS[modelMocks.calls % TEXTS.length] ?? "";

              modelMocks.calls += 1;
              modelMocks.models.push(route.model);

              return {
                ...openRouterCall,
                wire: {
                  memories: [
                    {
                      text,
                      kind: "knowledge",
                      scope: modelMocks.scope,
                      aboutMember: null,
                      validUntil: null,
                      operation: "add",
                      supersedes: null,
                      sources: [{ messageHandle: "s1", quote: null }],
                      salience: "detail",
                      entities: [],
                      relations: [],
                    },
                  ],
                  clarifications: [],
                },
              };
            });
      }),
    repairMemoryExtraction: () =>
      EffectRuntime.sync(() => ({ ...openRouterCall, wire: { memories: [], clarifications: [] } })),
  };
});

const continuations: Array<ScheduleChatImportMemoryOptions> = [];

const StubsLayer = Layer.mergeAll(
  TypeSafeUnconfiguredTestLayer,
  Layer.succeed(SearchSyncScheduler, {
    scheduleAgentConversationMessagesSync: () => Effect.void,
    scheduleAssetSync: () => Effect.void,
    scheduleCallTranscriptSync: () => Effect.void,
    scheduleLinkSync: () => Effect.void,
    schedulePostSync: () => Effect.void,
    schedulePostDecisionSync: () => Effect.void,
    scheduleMemorySync: () => Effect.void,
    scheduleMemoriesSync: () => Effect.void,
  }),
  Layer.succeed(MemoryScheduling, {
    ...memorySchedulingNoop,
    scheduleChatImportMemory: (options) =>
      Effect.sync(() => {
        continuations.push(options);
      }),
  }),
  MemoryRepositoryAccessAllowAll,
  AiObservabilityDisabled,
  OpenRouterClient.layer({ apiKey: Redacted.make("test-key") }).pipe(
    Layer.provide(FetchHttpClient.layer),
  ),
);

const testLayer = AgentMemory.DefaultWithoutDependencies.pipe(
  Layer.provideMerge(WebPages.Default),
  Layer.provideMerge(
    Layer.mergeAll(
      createAllDbsLayer({ seed: true }),
      MeilisearchTestLayer,
      RedisTestLayer,
      RedisKeyValueStoreLayer.pipe(Layer.provide(RedisTestLayer)),
      ChatImportSchedulingTest,
      StubsLayer,
    ),
  ),
);

const seed = (startedAtMs?: number) =>
  SeedChatImportMemory.run({ importId: SLACK_MEMORY_IMPORT_ID, startedAtMs }, Option.none());

const loadImport = Effect.flatMap(PrismaService, (db) =>
  db.chatImport.findUniqueOrThrow({ where: { id: SLACK_MEMORY_IMPORT_ID } }),
);

const resumeAtLastUnit = Effect.gen(function* () {
  const db = yield* PrismaService;

  yield* seedSlackMemoryArchive;
  yield* db.chatImport.update({
    where: { id: SLACK_MEMORY_IMPORT_ID },
    data: { memoryStatus: "running", memoryUnitsPlanned: 3, memoryUnitsDone: 2 },
  });
});

const providerResponse = (status: number) =>
  new AiError.HttpResponseError({
    module: "OpenRouterClient",
    method: "createChatCompletion",
    reason: "StatusCode",
    request: {
      method: "POST",
      url: "https://openrouter.ai/api/v1/chat/completions",
      urlParams: [],
      hash: Option.none(),
      headers: {},
    },
    response: { status, headers: {} },
  });

const finalized = [
  {
    job: "finalize",
    importId: SLACK_MEMORY_IMPORT_ID,
    reason: "completed",
    restartKey: "memory",
  },
];

const SYNTHETIC_IMPORT_ID = "slack-import-memory-synthetic";
const SYNTHETIC_PERSON_ID = "memory-person-synthetic";
const SYNTHETIC_CHANNELS = 25;
const SYNTHETIC_DAY_START = new Date("2026-05-01T00:00:00.000Z");
const SYNTHETIC_DAY_END = new Date("2026-05-02T00:00:00.000Z");

const syntheticChannel = (index: number) => `C_${String(index).padStart(2, "0")}`;

const batchWindowLoads = (newestChannel: number) =>
  Array.from({ length: CHAT_IMPORT_MEMORY_UNITS_PER_JOB }, (_, offset) => [
    expect.objectContaining({
      where: expect.objectContaining({
        sourceChannelId: syntheticChannel(newestChannel - offset),
        createdAt: { gte: SYNTHETIC_DAY_START, lt: SYNTHETIC_DAY_END },
      }),
    }),
  ]);

const seedSyntheticArchive = Effect.gen(function* () {
  const db = yield* PrismaService;

  yield* db.chatImport.create({
    data: {
      id: SYNTHETIC_IMPORT_ID,
      organizationId: REINTERSECT_ORG_ID,
      createdByMemberId: BRUNO_MEMBER_ID,
      provider: "slack",
      source: "export",
      status: "completed",
      messagesStatus: "completed",
      filesStatus: "completed",
      memoryStatus: "queued",
    },
  });
  yield* db.chatImportPerson.create({
    data: {
      id: SYNTHETIC_PERSON_ID,
      importId: SYNTHETIC_IMPORT_ID,
      sourceUserId: "U_SYNTHETIC",
      displayName: "Synthetic",
    },
  });
  yield* db.chatArchiveMessage.createMany({
    data: Array.from({ length: SYNTHETIC_CHANNELS * CHAT_IMPORT_MEMORY_MIN_MESSAGES }, (_, n) => {
      const channel = syntheticChannel(Math.floor(n / CHAT_IMPORT_MEMORY_MIN_MESSAGES));

      return {
        id: `synthetic_${n}`,
        organizationId: REINTERSECT_ORG_ID,
        importId: SYNTHETIC_IMPORT_ID,
        teamId: BRUNO_TEAM_ID,
        sourceChannelId: channel,
        provider: "slack" as const,
        sourceChannelName: channel.toLowerCase(),
        sourceMessageId: `${n}.000100`,
        kind: "message" as const,
        authorId: SYNTHETIC_PERSON_ID,
        plainText: `The ${channel} rota changes on day ${n}.`,
        createdAt: new Date(SYNTHETIC_DAY_START.getTime() + n * 60_000),
      };
    }),
  });
});

const seedSynthetic = (startedAtMs?: number) =>
  SeedChatImportMemory.run({ importId: SYNTHETIC_IMPORT_ID, startedAtMs }, Option.none());

const loadSyntheticImport = Effect.flatMap(PrismaService, (db) =>
  db.chatImport.findUniqueOrThrow({ where: { id: SYNTHETIC_IMPORT_ID } }),
);

describe("SeedChatImportMemory", () => {
  it.effect("extracts every planned unit, records the count and finalizes once", () =>
    Effect.gen(function* () {
      const posthog = yield* PosthogTest;
      const recorder = yield* ChatImportSchedulingRecorder;

      continuations.length = 0;
      modelMocks.calls = 0;
      modelMocks.models = [];
      yield* seedSlackMemoryArchive;
      yield* seed();

      const imported = yield* loadImport;
      const events = (yield* posthog.getCapturedEvents).filter(
        ({ event }) => event === "import_memory_completed",
      );

      expect(imported).toMatchObject({
        memoryStatus: "completed",
        memoryUnitsPlanned: 3,
        memoryUnitsDone: 3,
      });
      expect(imported.memoriesImported).toBeGreaterThan(0);
      expect(modelMocks.models.length).toBeGreaterThan(0);
      expect(new Set(modelMocks.models)).toEqual(new Set(["openai/gpt-6-luna:floor"]));
      expect(continuations).toEqual([]);
      expect(yield* Ref.get(recorder)).toEqual([
        {
          job: "finalize",
          importId: SLACK_MEMORY_IMPORT_ID,
          reason: "completed",
          restartKey: "memory",
        },
      ]);
      expect(events).toHaveLength(1);
      expect(events[0]?.properties).toMatchObject({
        import_id: SLACK_MEMORY_IMPORT_ID,
        units: 3,
        posts: 1,
        windows: 2,
        memories_added: imported.memoriesImported,
        capped: false,
      });

      yield* seed();

      expect(yield* loadImport).toMatchObject({ memoriesImported: imported.memoriesImported });
      expect(yield* Ref.get(recorder)).toHaveLength(1);
    }).pipe(Effect.provide(testLayer)),
  );

  it.effect("extracts a Discord import in AI privacy mode under Discord references", () =>
    Effect.gen(function* () {
      const db = yield* PrismaService;

      modelMocks.privacyModes = [];
      yield* seedSlackMemoryArchive;
      yield* db.chatImport.update({
        where: { id: SLACK_MEMORY_IMPORT_ID },
        data: { provider: "discord" },
      });
      yield* seed();

      const provenance = yield* db.agentMemoryProvenance.findMany({
        where: { externalRef: { not: null } },
        select: { externalRef: true },
      });

      expect(yield* loadImport).toMatchObject({ memoryStatus: "completed", memoryUnitsDone: 3 });
      expect(modelMocks.privacyModes.length).toBeGreaterThan(0);
      expect(new Set(modelMocks.privacyModes)).toEqual(new Set([true]));
      expect(new Set(provenance.map(({ externalRef }) => externalRef?.split(":")[0]))).toEqual(
        new Set(["discord"]),
      );
    }).pipe(Effect.provide(testLayer)),
  );

  it.effect(
    "writes no workspace memory from a private channel, also when the batch runs again",
    () =>
      Effect.gen(function* () {
        const db = yield* PrismaService;

        modelMocks.calls = 0;
        modelMocks.scope = { kind: "workspace" };
        yield* seedSlackMemoryArchive;
        yield* seedSlackMemoryChannels(["C_OPS"]);
        yield* seed();

        const firstCalls = modelMocks.calls;

        yield* db.chatImport.update({
          where: { id: SLACK_MEMORY_IMPORT_ID },
          data: { memoryStatus: "running", memoryUnitsDone: 0 },
        });
        yield* seed();
        modelMocks.scope = { kind: "circle", circleHandle: "c1" };

        const written = yield* db.agentMemoryProvenance.findMany({
          where: { externalRef: { startsWith: "slack:" } },
          select: { externalRef: true, memory: { select: { scopeKind: true } } },
        });

        expect(firstCalls).toBeGreaterThan(0);
        expect(modelMocks.calls).toBeGreaterThan(firstCalls);
        expect(
          written.filter(({ externalRef }) => externalRef?.startsWith("slack:C_OPS:")),
        ).toEqual([]);
        expect(new Set(written.map(({ externalRef }) => externalRef))).toEqual(
          new Set(["slack:C_RANDOM:2026-09-12"]),
        );
        expect(new Set(written.map(({ memory }) => memory.scopeKind))).toEqual(
          new Set(["workspace"]),
        );
      }).pipe(Effect.provide(testLayer)),
  );

  it.effect("skips channel days that already produced memories when a batch runs again", () =>
    Effect.gen(function* () {
      const db = yield* PrismaService;

      modelMocks.calls = 0;
      yield* seedSlackMemoryArchive;
      yield* seed();

      const first = yield* loadImport;
      const { calls } = modelMocks;

      yield* db.chatImport.update({
        where: { id: SLACK_MEMORY_IMPORT_ID },
        data: { memoryStatus: "running", memoryUnitsDone: 0 },
      });
      yield* seed();

      expect(modelMocks.calls).toBe(calls);
      expect(yield* loadImport).toMatchObject({
        memoryStatus: "completed",
        memoriesImported: first.memoriesImported,
      });
    }).pipe(Effect.provide(testLayer)),
  );

  it.effect("resumes after the units a previous run finished", () =>
    Effect.gen(function* () {
      const db = yield* PrismaService;

      continuations.length = 0;
      modelMocks.calls = 0;
      yield* seedSlackMemoryArchive;
      yield* db.chatImport.update({
        where: { id: SLACK_MEMORY_IMPORT_ID },
        data: { memoryStatus: "running", memoryUnitsPlanned: 3, memoryUnitsDone: 2 },
      });
      yield* seed(1);

      expect(yield* loadImport).toMatchObject({ memoryStatus: "completed", memoryUnitsDone: 3 });
      expect(modelMocks.calls).toBe(1);
    }).pipe(Effect.provide(testLayer)),
  );

  it.effect("leaves a cancelled import alone", () =>
    Effect.gen(function* () {
      const db = yield* PrismaService;

      modelMocks.calls = 0;
      yield* seedSlackMemoryArchive;
      yield* db.chatImport.update({
        where: { id: SLACK_MEMORY_IMPORT_ID },
        data: { status: "cancelled" },
      });
      yield* seed();

      expect(yield* loadImport).toMatchObject({ memoryStatus: "queued", memoryUnitsDone: 0 });
      expect(modelMocks.calls).toBe(0);
    }).pipe(Effect.provide(testLayer)),
  );

  it.effect("loads only the channel days of the units its batch owns", () =>
    Effect.gen(function* () {
      const db = yield* PrismaService;

      continuations.length = 0;
      modelMocks.calls = 0;
      yield* seedSyntheticArchive;

      const findMany = vi.spyOn(db.chatArchiveMessage, "findMany");

      yield* seedSynthetic(0);

      const windowLoads = findMany.mock.calls.filter(
        ([args]) => args.where?.createdAt !== undefined,
      );
      const otherLoads = findMany.mock.calls.filter(
        ([args]) => args.where?.createdAt === undefined,
      );

      expect(windowLoads).toHaveLength(CHAT_IMPORT_MEMORY_UNITS_PER_JOB);
      expect(windowLoads).toEqual(expect.arrayContaining(batchWindowLoads(SYNTHETIC_CHANNELS - 1)));
      expect(new Set(otherLoads.map(([args]) => args.where?.kind))).toEqual(
        new Set(["threadParent"]),
      );
      expect(yield* loadSyntheticImport).toMatchObject({
        memoryStatus: "running",
        memoryUnitsPlanned: SYNTHETIC_CHANNELS,
        memoryUnitsDone: CHAT_IMPORT_MEMORY_UNITS_PER_JOB,
      });
      expect(modelMocks.calls).toBe(CHAT_IMPORT_MEMORY_UNITS_PER_JOB);
      expect(continuations).toEqual([
        {
          importId: SYNTHETIC_IMPORT_ID,
          startedAtMs: 0,
          unitsDone: CHAT_IMPORT_MEMORY_UNITS_PER_JOB,
        },
      ]);
    }).pipe(Effect.provide(testLayer)),
  );

  it.effect(
    "leaves a terminally failed batch for the sweep to resume after its committed units",
    () =>
      Effect.gen(function* () {
        const db = yield* PrismaService;
        const recorder = yield* ChatImportSchedulingRecorder;

        continuations.length = 0;
        modelMocks.calls = 0;
        yield* seedSyntheticArchive;

        const unavailable = new AddJobError({
          jobId: "seed-chat-import-memory",
          originalError: Option.none(),
        });
        const failed = yield* seedSynthetic(0).pipe(
          Effect.provideService(MemoryScheduling, {
            ...memorySchedulingNoop,
            scheduleChatImportMemory: () => Effect.fail(unavailable),
          }),
          Effect.exit,
        );

        expect(failed).toStrictEqual(Exit.fail(unavailable));
        expect(yield* loadSyntheticImport).toMatchObject({
          status: "completed",
          memoryStatus: "running",
          memoryUnitsPlanned: SYNTHETIC_CHANNELS,
          memoryUnitsDone: CHAT_IMPORT_MEMORY_UNITS_PER_JOB,
        });

        const findMany = vi.spyOn(db.chatArchiveMessage, "findMany");

        yield* seedSynthetic();

        const resumedLoads = findMany.mock.calls.filter(
          ([args]) => args.where?.createdAt !== undefined,
        );

        expect(resumedLoads).toHaveLength(CHAT_IMPORT_MEMORY_UNITS_PER_JOB);
        expect(resumedLoads).toEqual(
          expect.arrayContaining(
            batchWindowLoads(SYNTHETIC_CHANNELS - 1 - CHAT_IMPORT_MEMORY_UNITS_PER_JOB),
          ),
        );
        expect(continuations).toEqual([
          {
            importId: SYNTHETIC_IMPORT_ID,
            startedAtMs: 0,
            unitsDone: 2 * CHAT_IMPORT_MEMORY_UNITS_PER_JOB,
          },
        ]);

        yield* seedSynthetic(0);

        expect(yield* loadSyntheticImport).toMatchObject({
          memoryStatus: "completed",
          memoryUnitsPlanned: SYNTHETIC_CHANNELS,
          memoryUnitsDone: SYNTHETIC_CHANNELS,
        });
        expect(modelMocks.calls).toBe(SYNTHETIC_CHANNELS);
        expect(yield* Ref.get(recorder)).toEqual([
          {
            job: "finalize",
            importId: SYNTHETIC_IMPORT_ID,
            reason: "completed",
            restartKey: "memory",
          },
        ]);
      }).pipe(Effect.provide(testLayer)),
  );

  it.effect("skips a unit whose model output is malformed and still finishes the import", () =>
    Effect.gen(function* () {
      const recorder = yield* ChatImportSchedulingRecorder;

      continuations.length = 0;
      modelMocks.calls = 0;
      modelMocks.failures = [
        new AiError.MalformedOutput({
          module: "OpenRouterLanguageModel",
          method: "generateObject",
          description: "The extraction did not match its schema.",
        }),
      ];
      yield* resumeAtLastUnit;
      yield* seed(1);

      expect(modelMocks.failures).toEqual([]);
      expect(modelMocks.calls).toBe(0);
      expect(yield* loadImport).toMatchObject({
        memoryStatus: "completed",
        memoryUnitsDone: 3,
        memoriesImported: 0,
      });
      expect(yield* Ref.get(recorder)).toEqual(finalized);
    }).pipe(Effect.provide(testLayer)),
  );

  it.effect.each([
    { status: 400, rejection: "a bad request" },
    { status: 403, rejection: "a moderation refusal" },
  ])("skips a unit the model provider rejects as $rejection", ({ status }) =>
    Effect.gen(function* () {
      continuations.length = 0;
      modelMocks.calls = 0;
      modelMocks.failures = [providerResponse(status)];
      yield* resumeAtLastUnit;
      yield* seed(1);

      expect(modelMocks.failures).toEqual([]);
      expect(yield* loadImport).toMatchObject({ memoryStatus: "completed", memoryUnitsDone: 3 });
    }).pipe(Effect.provide(testLayer)),
  );

  it.effect.each([401, 402, 404])(
    "fails the batch when the model provider answers %i for the whole account",
    (status) =>
      Effect.gen(function* () {
        const rejected = providerResponse(status);

        continuations.length = 0;
        modelMocks.calls = 0;
        modelMocks.failures = [rejected];
        yield* resumeAtLastUnit;

        const failed = yield* seed(1).pipe(Effect.exit);

        expect(failed).toStrictEqual(Exit.fail(rejected));
        expect(yield* loadImport).toMatchObject({ memoryStatus: "running", memoryUnitsDone: 2 });
      }).pipe(Effect.provide(testLayer)),
  );

  it.effect("fails the batch while the model provider stays unavailable", () =>
    Effect.gen(function* () {
      const recorder = yield* ChatImportSchedulingRecorder;

      const unavailable = providerResponse(503);

      continuations.length = 0;
      modelMocks.calls = 0;
      modelMocks.failures = [unavailable];
      yield* resumeAtLastUnit;

      const failed = yield* seed(1).pipe(Effect.exit);

      expect(failed).toStrictEqual(Exit.fail(unavailable));
      expect(yield* loadImport).toMatchObject({ memoryStatus: "running", memoryUnitsDone: 2 });
      expect(continuations).toEqual([]);
      expect(yield* Ref.get(recorder)).toEqual([]);
    }).pipe(Effect.provide(testLayer)),
  );

  it.effect("fails the batch on a database outage and resumes from the committed units", () =>
    Effect.gen(function* () {
      const db = yield* PrismaService;
      const recorder = yield* ChatImportSchedulingRecorder;

      const outage = new PrismaConnectionError({
        cause: new Prisma.PrismaClientKnownRequestError("Timed out fetching a connection", {
          code: "P2024",
          clientVersion: "7",
        }),
        operation: "findFirst",
        model: "AgentMemoryProvenance",
      });

      continuations.length = 0;
      modelMocks.calls = 0;
      modelMocks.failures = [];
      yield* resumeAtLastUnit;

      const provenance = vi
        .spyOn(db.agentMemoryProvenance, "findFirst")
        .mockReturnValueOnce(Effect.fail(outage));
      const failed = yield* seed(1).pipe(Effect.exit);

      expect(failed).toStrictEqual(Exit.fail(outage));
      expect(yield* loadImport).toMatchObject({
        memoryStatus: "running",
        memoryUnitsDone: 2,
        memoriesImported: 0,
      });
      expect(modelMocks.calls).toBe(0);
      expect(continuations).toEqual([]);
      expect(yield* Ref.get(recorder)).toEqual([]);

      provenance.mockRestore();
      yield* seed(1);

      expect(yield* loadImport).toMatchObject({ memoryStatus: "completed", memoryUnitsDone: 3 });
      expect(modelMocks.calls).toBe(1);
      expect(yield* Ref.get(recorder)).toEqual(finalized);
    }).pipe(Effect.provide(testLayer)),
  );
});
