import type { ScheduleSlackImportMemoryOptions } from "#memory/scheduling";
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
import { AddJobError } from "#exports/errors/index";
import { SeedSlackImportMemory } from "#jobs/seedSlackImportMemory";
import { MemoryScheduling } from "#memory/scheduling";
import { SearchSyncScheduler } from "#services/searchSync";
import {
  SLACK_IMPORT_MEMORY_UNITS_PER_JOB,
  SLACK_MEMORY_MIN_MESSAGES,
} from "#slackImport/constants";
import { SlackImportSchedulingRecorder, SlackImportSchedulingTest } from "#slackImport/scheduling";
import { memorySchedulingNoop } from "#testFixtures/memoryScheduling";
import { SLACK_MEMORY_IMPORT_ID, seedSlackMemoryArchive } from "#testFixtures/slackArchiveMemory";

const modelMocks = vi.hoisted(() => ({
  calls: 0,
  failures: [] as Array<unknown>,
  models: [] as Array<string | undefined>,
}));

vi.mock("#memory/model", async (importOriginal) => {
  const actual = await importOriginal<typeof import("#memory/model")>();
  const { Effect: EffectRuntime } = await import("effect");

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
      modelMocks.failures.length > 0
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
                    scope: { kind: "circle", circleHandle: "c1" },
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
          }),
    repairMemoryExtraction: () =>
      EffectRuntime.sync(() => ({ ...openRouterCall, wire: { memories: [], clarifications: [] } })),
  };
});

const continuations: Array<ScheduleSlackImportMemoryOptions> = [];

const StubsLayer = Layer.mergeAll(
  Layer.succeed(SearchSyncScheduler, {
    scheduleAgentConversationMessagesSync: () => Effect.void,
    scheduleAssetSync: () => Effect.void,
    scheduleCallTranscriptSync: () => Effect.void,
    scheduleLinkSync: () => Effect.void,
    schedulePostSync: () => Effect.void,
    schedulePostDecisionSync: () => Effect.void,
    scheduleMemorySync: () => Effect.void,
  }),
  Layer.succeed(MemoryScheduling, {
    ...memorySchedulingNoop,
    scheduleSlackImportMemory: (options) =>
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
      SlackImportSchedulingTest,
      StubsLayer,
    ),
  ),
);

const seed = (startedAtMs?: number) =>
  SeedSlackImportMemory.run({ importId: SLACK_MEMORY_IMPORT_ID, startedAtMs }, Option.none());

const loadImport = Effect.flatMap(PrismaService, (db) =>
  db.slackImport.findUniqueOrThrow({ where: { id: SLACK_MEMORY_IMPORT_ID } }),
);

const resumeAtLastUnit = Effect.gen(function* () {
  const db = yield* PrismaService;

  yield* seedSlackMemoryArchive;
  yield* db.slackImport.update({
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
  Array.from({ length: SLACK_IMPORT_MEMORY_UNITS_PER_JOB }, (_, offset) => [
    expect.objectContaining({
      where: expect.objectContaining({
        slackChannelId: syntheticChannel(newestChannel - offset),
        createdAt: { gte: SYNTHETIC_DAY_START, lt: SYNTHETIC_DAY_END },
      }),
    }),
  ]);

const seedSyntheticArchive = Effect.gen(function* () {
  const db = yield* PrismaService;

  yield* db.slackImport.create({
    data: {
      id: SYNTHETIC_IMPORT_ID,
      organizationId: REINTERSECT_ORG_ID,
      createdByMemberId: BRUNO_MEMBER_ID,
      source: "export",
      status: "completed",
      messagesStatus: "completed",
      filesStatus: "completed",
      memoryStatus: "queued",
    },
  });
  yield* db.slackImportPerson.create({
    data: {
      id: SYNTHETIC_PERSON_ID,
      importId: SYNTHETIC_IMPORT_ID,
      slackUserId: "U_SYNTHETIC",
      displayName: "Synthetic",
    },
  });
  yield* db.slackArchiveMessage.createMany({
    data: Array.from({ length: SYNTHETIC_CHANNELS * SLACK_MEMORY_MIN_MESSAGES }, (_, n) => {
      const channel = syntheticChannel(Math.floor(n / SLACK_MEMORY_MIN_MESSAGES));

      return {
        id: `synthetic_${n}`,
        organizationId: REINTERSECT_ORG_ID,
        importId: SYNTHETIC_IMPORT_ID,
        teamId: BRUNO_TEAM_ID,
        slackChannelId: channel,
        slackChannelName: channel.toLowerCase(),
        ts: `${n}.000100`,
        kind: "message" as const,
        authorId: SYNTHETIC_PERSON_ID,
        plainText: `The ${channel} rota changes on day ${n}.`,
        createdAt: new Date(SYNTHETIC_DAY_START.getTime() + n * 60_000),
      };
    }),
  });
});

const seedSynthetic = (startedAtMs?: number) =>
  SeedSlackImportMemory.run({ importId: SYNTHETIC_IMPORT_ID, startedAtMs }, Option.none());

const loadSyntheticImport = Effect.flatMap(PrismaService, (db) =>
  db.slackImport.findUniqueOrThrow({ where: { id: SYNTHETIC_IMPORT_ID } }),
);

describe("SeedSlackImportMemory", () => {
  it.effect("extracts every planned unit, records the count and finalizes once", () =>
    Effect.gen(function* () {
      const posthog = yield* PosthogTest;
      const recorder = yield* SlackImportSchedulingRecorder;

      continuations.length = 0;
      modelMocks.calls = 0;
      modelMocks.models = [];
      yield* seedSlackMemoryArchive;
      yield* seed();

      const imported = yield* loadImport;
      const events = (yield* posthog.getCapturedEvents).filter(
        ({ event }) => event === "slack_import_memory_completed",
      );

      expect(imported).toMatchObject({
        memoryStatus: "completed",
        memoryUnitsPlanned: 3,
        memoryUnitsDone: 3,
      });
      expect(imported.memoriesImported).toBeGreaterThan(0);
      expect(modelMocks.models.length).toBeGreaterThan(0);
      expect(new Set(modelMocks.models)).toEqual(new Set(["openai/gpt-5.6-luna"]));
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

  it.effect("skips channel days that already produced memories when a batch runs again", () =>
    Effect.gen(function* () {
      const db = yield* PrismaService;

      modelMocks.calls = 0;
      yield* seedSlackMemoryArchive;
      yield* seed();

      const first = yield* loadImport;
      const { calls } = modelMocks;

      yield* db.slackImport.update({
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
      yield* db.slackImport.update({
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
      yield* db.slackImport.update({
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

      const findMany = vi.spyOn(db.slackArchiveMessage, "findMany");

      yield* seedSynthetic(0);

      const windowLoads = findMany.mock.calls.filter(
        ([args]) => args.where?.createdAt !== undefined,
      );
      const otherLoads = findMany.mock.calls.filter(
        ([args]) => args.where?.createdAt === undefined,
      );

      expect(windowLoads).toHaveLength(SLACK_IMPORT_MEMORY_UNITS_PER_JOB);
      expect(windowLoads).toEqual(expect.arrayContaining(batchWindowLoads(SYNTHETIC_CHANNELS - 1)));
      expect(new Set(otherLoads.map(([args]) => args.where?.kind))).toEqual(
        new Set(["threadParent"]),
      );
      expect(yield* loadSyntheticImport).toMatchObject({
        memoryStatus: "running",
        memoryUnitsPlanned: SYNTHETIC_CHANNELS,
        memoryUnitsDone: SLACK_IMPORT_MEMORY_UNITS_PER_JOB,
      });
      expect(modelMocks.calls).toBe(SLACK_IMPORT_MEMORY_UNITS_PER_JOB);
      expect(continuations).toEqual([
        {
          importId: SYNTHETIC_IMPORT_ID,
          startedAtMs: 0,
          unitsDone: SLACK_IMPORT_MEMORY_UNITS_PER_JOB,
        },
      ]);
    }).pipe(Effect.provide(testLayer)),
  );

  it.effect(
    "leaves a terminally failed batch for the sweep to resume after its committed units",
    () =>
      Effect.gen(function* () {
        const db = yield* PrismaService;
        const recorder = yield* SlackImportSchedulingRecorder;

        continuations.length = 0;
        modelMocks.calls = 0;
        yield* seedSyntheticArchive;

        const unavailable = new AddJobError({
          jobId: "seed-slack-import-memory",
          originalError: Option.none(),
        });
        const failed = yield* seedSynthetic(0).pipe(
          Effect.provideService(MemoryScheduling, {
            ...memorySchedulingNoop,
            scheduleSlackImportMemory: () => Effect.fail(unavailable),
          }),
          Effect.exit,
        );

        expect(failed).toStrictEqual(Exit.fail(unavailable));
        expect(yield* loadSyntheticImport).toMatchObject({
          status: "completed",
          memoryStatus: "running",
          memoryUnitsPlanned: SYNTHETIC_CHANNELS,
          memoryUnitsDone: SLACK_IMPORT_MEMORY_UNITS_PER_JOB,
        });

        const findMany = vi.spyOn(db.slackArchiveMessage, "findMany");

        yield* seedSynthetic();

        const resumedLoads = findMany.mock.calls.filter(
          ([args]) => args.where?.createdAt !== undefined,
        );

        expect(resumedLoads).toHaveLength(SLACK_IMPORT_MEMORY_UNITS_PER_JOB);
        expect(resumedLoads).toEqual(
          expect.arrayContaining(
            batchWindowLoads(SYNTHETIC_CHANNELS - 1 - SLACK_IMPORT_MEMORY_UNITS_PER_JOB),
          ),
        );
        expect(continuations).toEqual([
          {
            importId: SYNTHETIC_IMPORT_ID,
            startedAtMs: 0,
            unitsDone: 2 * SLACK_IMPORT_MEMORY_UNITS_PER_JOB,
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
      const recorder = yield* SlackImportSchedulingRecorder;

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
      const recorder = yield* SlackImportSchedulingRecorder;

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
      const recorder = yield* SlackImportSchedulingRecorder;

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
