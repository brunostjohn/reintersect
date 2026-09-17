import type { MemoryBenchRunSteps } from "#evals/memory/bench/steps";
import type {
  MemoryBenchIngestRecord,
  MemoryBenchJudgement,
  MemoryBenchmark,
  MemoryBenchmarkCase,
} from "#evals/memory/bench/types";
import type { MemoryEvalHalt } from "#evals/memory/runs/halt";
import { FileSystem } from "@effect/platform";
import { BunContext } from "@effect/platform-bun";
import { describe, expect, it } from "@effect/vitest";
import { Array, ConfigProvider, Deferred, Effect, Exit, Option, Order, Ref } from "effect";
import { runMemoryBenchmark } from "#evals/memory/bench/run";
import { MEMORY_BENCH_STOP_FILE } from "#evals/memory/bench/runArtifact";
import { MEMORY_EVAL_ZERO_USAGE, memoryEvalModelUsage } from "#evals/memory/runs/usage";

const JUDGE_MODEL = "anthropic/claude-sonnet-5";

const OPENROUTER_ROUTE = { label: "openrouter", route: { kind: "openrouter" } } as const;

const BARRIER_TIMEOUT = "5 seconds";

const withJudge = (entries: ReadonlyArray<readonly [string, string]>) =>
  ConfigProvider.fromMap(new Map([["AI_MEMORY_JUDGE_MODEL", JUDGE_MODEL], ...entries])).pipe(
    ConfigProvider.orElse(() => ConfigProvider.fromEnv()),
  );

interface BenchCaseFixture {
  readonly addedSessionIds?: ReadonlyArray<string>;
  readonly baseCaseId?: string | null;
  readonly benchmark?: MemoryBenchmark;
  readonly caseId: string;
}

const benchCaseOf = ({
  addedSessionIds = [],
  baseCaseId = null,
  benchmark = "locomo",
  caseId,
}: BenchCaseFixture): MemoryBenchmarkCase => ({
  benchmark,
  caseId,
  baseCaseId,
  addedSessionIds,
  circles: [],
  people: [
    { handle: "a", name: "Alice", role: "person" },
    { handle: "b", name: "Bob", role: "person" },
  ],
  sessions: [
    {
      id: "s1",
      date: new Date("2026-01-01T00:00:00.000Z"),
      turns: [{ id: "t1", speaker: "a", text: "I moved to Lisbon" }],
    },
  ],
  questions: [
    {
      id: `${caseId}-q1`,
      category: "single-hop",
      question: "Where does Alice live?",
      questionDate: null,
      answers: ["Lisbon"],
      rubric: null,
      evidence: { sessionIds: ["s1"], turnIds: ["t1"] },
      extra: {},
    },
  ],
});

const plusCaseOf = (caseId: string, baseCaseId: string) =>
  benchCaseOf({
    addedSessionIds: ["cue"],
    baseCaseId,
    benchmark: "locomo-plus",
    caseId,
  });

const seededArtifact = (benchmark: MemoryBenchmark, caseId: string, costUsd: number) =>
  JSON.stringify({
    benchmark,
    caseId,
    baseCaseId: null,
    tier: "smoke",
    route: "openrouter",
    concurrency: 4,
    costUsd,
    retrievalMode: "keyword",
    answerModel: "openai/gpt-5.6-luna",
    judgeModel: JUDGE_MODEL,
    promptVersion: "2026-09-15.1",
    ingest: {
      caseId,
      sessionsIngested: 1,
      windows: 1,
      extractionCalls: 1,
      cacheHits: 0,
      memoriesWritten: 2,
      usage: MEMORY_EVAL_ZERO_USAGE,
      route: "openrouter",
      model: "openai/gpt-5.6-luna",
    },
    answers: [],
    judgements: [],
    startedAt: "2026-09-15T00:00:00.000Z",
    finishedAt: "2026-09-15T00:01:00.000Z",
    writtenAt: "2026-09-15T00:01:01.000Z",
  });

const scratchOf = (organizationId: string) => ({
  organizationId,
  subject: { memberId: "member", orgId: organizationId, userId: "user" },
  memberIdByHandle: new Map([["a", "member"]]),
  userIdByHandle: new Map([["a", "user"]]),
  sessionConversationIds: new Map([["s1", "conversation"]]),
  teamIdByHandle: new Map(),
  turnMessageIds: new Map([["s1:t1", "message"]]),
});

const ingestRecordOf = (caseId: string, costUsd: number): MemoryBenchIngestRecord => ({
  caseId,
  sessionsIngested: 1,
  windows: 1,
  extractionCalls: 1,
  cacheHits: 1,
  memoriesWritten: 3,
  usage: memoryEvalModelUsage({ inputTokens: 100, outputTokens: 20 }, costUsd),
  route: "openrouter",
  model: "openai/gpt-5.6-luna",
});

interface StubStepsOptions {
  readonly barrier?: {
    readonly entered: Ref.Ref<number>;
    readonly gate: Deferred.Deferred<void>;
    readonly width: number;
  };
  readonly calls: Ref.Ref<ReadonlyArray<string>>;
  readonly cases: ReadonlyArray<MemoryBenchmarkCase>;
  readonly dieOnCaseId?: string;
  readonly dieOnIngestCaseId?: string;
  readonly haltOnCaseId?: string;
  readonly ingestCostUsd?: number;
}

const stubSteps = ({
  barrier,
  calls,
  cases,
  dieOnCaseId,
  dieOnIngestCaseId,
  haltOnCaseId,
  ingestCostUsd = 0.25,
}: StubStepsOptions): MemoryBenchRunSteps<never> => {
  const record = (label: string) => Ref.update(calls, Array.append(label));
  const dieOnQuestion = (questionId: string) =>
    dieOnCaseId === undefined || questionId !== `${dieOnCaseId}-q1`
      ? Effect.void
      : Effect.die(`the answer step failed on ${questionId}`);
  const dieOnIngest = (caseId: string) =>
    caseId === dieOnIngestCaseId
      ? Effect.die(`the ingest window failed on ${caseId}`)
      : Effect.void;
  const signalHalt = (halt: MemoryEvalHalt | undefined, caseId: string) =>
    halt === undefined || caseId !== haltOnCaseId
      ? Effect.void
      : halt.signal({
          kind: "usage_limit",
          provider: "OpenRouter",
          message: "the OpenRouter key hit its usage limit",
          resetsAt: null,
        });
  const waitForPeers = (caseId: string) =>
    barrier === undefined
      ? Effect.void
      : Ref.updateAndGet(barrier.entered, (count) => count + 1).pipe(
          Effect.flatMap((entered) =>
            entered < barrier.width
              ? Deferred.await(barrier.gate)
              : Deferred.succeed(barrier.gate, undefined),
          ),
          Effect.timeout(BARRIER_TIMEOUT),
          Effect.catchTag("TimeoutException", () => record(`alone:${caseId}`)),
        );

  return {
    answer: ({ question }) =>
      record(`answer:${question.id}`).pipe(
        Effect.andThen(dieOnQuestion(question.id)),
        Effect.as({
          answer: "Lisbon",
          contextChars: 42,
          durationMs: 20,
          model: "openai/gpt-5.6-luna",
          promptVersion: "2026-09-15.1",
          reasoningEffort: "low" as const,
          usage: memoryEvalModelUsage({ inputTokens: 10, outputTokens: 2 }, 0.01),
        }),
      ),
    cleanup: ({ scratch }) => record(`cleanup:${String(scratch.organizationId)}`),
    cleanupBase: ({ base }) => record(`cleanupBase:${base.baseCaseId}`),
    ingest: ({ benchCase, halt, skipSessionIds }) =>
      record(`ingest:${benchCase.caseId}:skip=${Array.join(skipSessionIds ?? [], ",")}`).pipe(
        Effect.tap(() => signalHalt(halt, benchCase.caseId)),
        Effect.andThen(dieOnIngest(benchCase.caseId)),
        Effect.as({
          addedIds: [`memory-${benchCase.caseId}`],
          record: ingestRecordOf(benchCase.caseId, ingestCostUsd),
          supersessions: [],
        }),
      ),
    ingestCue: ({ benchCase, halt }) =>
      record(`ingestCue:${benchCase.caseId}`).pipe(
        Effect.tap(() => signalHalt(halt, benchCase.caseId)),
        Effect.andThen(dieOnIngest(benchCase.caseId)),
        Effect.as({
          addedIds: [`memory-${benchCase.caseId}`],
          record: ingestRecordOf(benchCase.caseId, ingestCostUsd),
          supersessions: [],
        }),
      ),
    judge: ({ question, retrievalRecall }) =>
      record(`judge:${question.id}`).pipe(
        Effect.as({
          questionId: question.id,
          score: 1,
          label: "CORRECT",
          f1: 1,
          bleu1: 1,
          retrievalRecall,
          usage: memoryEvalModelUsage({ inputTokens: 30, outputTokens: 3 }, 0.02),
        } satisfies MemoryBenchJudgement),
      ),
    load: () => record("load").pipe(Effect.as([...cases])),
    makeCache: ({ cacheDir }) =>
      record(`cache:${cacheDir.endsWith("cache")}`).pipe(
        Effect.as({ get: () => Effect.succeedNone, put: () => Effect.void }),
      ),
    prepare: ({ benchCase }) =>
      record(`prepare:${benchCase.caseId}`).pipe(
        Effect.tap(() => waitForPeers(benchCase.caseId)),
        Effect.as(scratchOf(`org-${benchCase.caseId}`)),
      ),
    prepareBase: ({ baseCaseId }) =>
      record(`prepareBase:${baseCaseId}`).pipe(
        Effect.as({
          baseCaseId,
          ingest: ingestRecordOf(baseCaseId, 0),
          scratch: scratchOf(`org-${baseCaseId}`),
        }),
      ),
    prepareCue: ({ base, benchCase }) =>
      record(`prepareCue:${benchCase.caseId}`).pipe(
        Effect.as({
          conversationIds: [`conversation-${benchCase.caseId}`],
          scratch: base.scratch,
        }),
      ),
    retractCue: ({ addedIds }) => record(`retractCue:${Array.join(addedIds, ",")}`),
    retrieve: ({ question }) =>
      record(`retrieve:${question.id}`).pipe(
        Effect.as({
          names: [],
          relations: [],
          retrieved: [
            {
              memoryId: "memory-1",
              text: "Alice lives in Lisbon",
              kind: "fact",
              sourceSessionIds: ["s1"],
              sourceTurnIds: ["t1"],
            },
          ],
          retrievalMs: 5,
          retrievalMode: "keyword" as const,
          retrieval: { hops: 0 as const, hopHits: 0 },
        }),
      ),
  };
};

interface HarnessOptions extends Omit<StubStepsOptions, "barrier" | "calls"> {
  readonly barrierWidth?: number;
  readonly benchmark?: MemoryBenchmark;
  readonly capUsd?: number;
  readonly concurrency?: number;
  readonly judgeModel?: boolean;
  readonly limit?: number;
  readonly otherSeed?: ReadonlyArray<readonly [MemoryBenchmark, string, number]>;
  readonly seed?: ReadonlyArray<readonly [string, number]>;
  readonly stopped?: boolean;
}

const runBench = ({
  barrierWidth,
  benchmark = "locomo",
  capUsd,
  cases,
  concurrency,
  dieOnCaseId,
  dieOnIngestCaseId,
  haltOnCaseId,
  ingestCostUsd,
  judgeModel = true,
  limit,
  otherSeed = [],
  seed = [],
  stopped = false,
}: HarnessOptions) =>
  Effect.gen(function* () {
    const fileSystem = yield* FileSystem.FileSystem;
    const outDir = yield* fileSystem.makeTempDirectoryScoped();

    yield* fileSystem.makeDirectory(`${outDir}/${benchmark}`, { recursive: true });
    yield* Effect.forEach(
      seed,
      ([caseId, costUsd]) =>
        fileSystem.writeFileString(
          `${outDir}/${benchmark}/${caseId}.json`,
          seededArtifact(benchmark, caseId, costUsd),
        ),
      { discard: true },
    );
    yield* Effect.forEach(
      otherSeed,
      ([otherBenchmark, caseId, costUsd]) =>
        fileSystem
          .makeDirectory(`${outDir}/${otherBenchmark}`, { recursive: true })
          .pipe(
            Effect.andThen(
              fileSystem.writeFileString(
                `${outDir}/${otherBenchmark}/${caseId}.json`,
                seededArtifact(otherBenchmark, caseId, costUsd),
              ),
            ),
          ),
      { discard: true },
    );

    if (stopped) {
      yield* fileSystem.writeFileString(
        `${outDir}/${benchmark}/${MEMORY_BENCH_STOP_FILE}`,
        JSON.stringify({ kind: "cost_cap", reason: "a previous run stopped here" }),
      );
    }

    const calls = yield* Ref.make<ReadonlyArray<string>>(Array.empty());
    const barrier =
      barrierWidth === undefined
        ? undefined
        : {
            entered: yield* Ref.make(0),
            gate: yield* Deferred.make<void>(),
            width: barrierWidth,
          };
    const exit = yield* runMemoryBenchmark({
      benchmark,
      capUsd,
      concurrency,
      dataDir: "unused-by-the-stub",
      limit,
      outDir,
      route: OPENROUTER_ROUTE,
      steps: stubSteps({
        barrier,
        calls,
        cases,
        dieOnCaseId,
        dieOnIngestCaseId,
        haltOnCaseId,
        ingestCostUsd,
      }),
      tier: "smoke",
    }).pipe(
      Effect.withConfigProvider(
        judgeModel
          ? withJudge([])
          : ConfigProvider.fromMap(new Map([["MEMORY_EVAL_CONCURRENCY", "1"]])),
      ),
      Effect.exit,
    );
    const written = yield* fileSystem.readDirectory(`${outDir}/${benchmark}`);

    return { calls: yield* Ref.get(calls), exit, fileSystem, outDir, written };
  }).pipe(Effect.provide(BunContext.layer));

const readJson = (fileSystem: FileSystem.FileSystem, path: string) =>
  fileSystem
    .readFileString(path)
    .pipe(Effect.map((raw) => JSON.parse(raw) as Record<string, never>));

describe("runMemoryBenchmark", () => {
  it.scoped("writes one artifact per case and cleans the scratch organisation up", () =>
    Effect.gen(function* () {
      const { calls, exit, fileSystem, outDir, written } = yield* runBench({
        cases: [benchCaseOf({ caseId: "locomo-1" }), benchCaseOf({ caseId: "locomo-2" })],
      });

      expect(Exit.isSuccess(exit)).toBe(true);
      expect(Array.sort(written, Order.string)).toStrictEqual(["locomo-1.json", "locomo-2.json"]);

      const artifact = yield* readJson(fileSystem, `${outDir}/locomo/locomo-1.json`);

      expect(artifact).toMatchObject({
        benchmark: "locomo",
        caseId: "locomo-1",
        baseCaseId: null,
        concurrency: 4,
        tier: "smoke",
        route: "openrouter",
        judgeModel: JUDGE_MODEL,
        retrievalMode: "keyword",
      });
      expect(artifact.costUsd).toBeCloseTo(0.28, 10);
      expect(Array.filter(calls, (call) => call.startsWith("cleanup:")).length).toBe(2);
      expect(calls).toContain("retrieve:locomo-1-q1");
      expect(calls).toContain("judge:locomo-1-q1");
    }),
  );

  it.scoped("records the evidence speakers and no added-session flag on a plain case", () =>
    Effect.gen(function* () {
      const { fileSystem, outDir } = yield* runBench({
        cases: [benchCaseOf({ caseId: "locomo-1" })],
      });
      const artifact = yield* readJson(fileSystem, `${outDir}/locomo/locomo-1.json`);

      expect(artifact.answers).toStrictEqual([
        expect.objectContaining({ evidenceSpeakers: ["a"], addedSessionRetrieved: null }),
      ]);
    }),
  );

  it.scoped("skips a case whose artifact is already on disk", () =>
    Effect.gen(function* () {
      const { calls, exit } = yield* runBench({
        cases: [benchCaseOf({ caseId: "locomo-1" }), benchCaseOf({ caseId: "locomo-2" })],
        seed: [["locomo-1", 0.1]],
      });

      expect(Exit.isSuccess(exit)).toBe(true);
      expect(calls).not.toContain("prepare:locomo-1");
      expect(calls).toContain("prepare:locomo-2");
    }),
  );

  it.scoped("passes the trigger session skip for locomo-plus only", () =>
    Effect.gen(function* () {
      const plus = yield* runBench({
        benchmark: "locomo-plus",
        cases: [benchCaseOf({ benchmark: "locomo-plus", caseId: "locomo-plus-0" })],
      });
      const locomo = yield* runBench({ cases: [benchCaseOf({ caseId: "locomo-1" })] });

      expect(plus.calls).toContain("ingest:locomo-plus-0:skip=trigger");
      expect(locomo.calls).toContain("ingest:locomo-1:skip=");
    }),
  );

  it.scoped("ingests a shared base once per group and retracts each item's own sessions", () =>
    Effect.gen(function* () {
      const { calls, exit, fileSystem, outDir, written } = yield* runBench({
        benchmark: "locomo-plus",
        cases: [
          plusCaseOf("locomo-plus-0", "locomo-1"),
          plusCaseOf("locomo-plus-1", "locomo-1"),
          plusCaseOf("locomo-plus-2", "locomo-2"),
        ],
        concurrency: 1,
      });

      expect(Exit.isSuccess(exit)).toBe(true);
      expect(written).toHaveLength(3);
      expect(Array.filter(calls, (call) => call === "prepareBase:locomo-1")).toHaveLength(1);
      expect(Array.filter(calls, (call) => call === "prepareBase:locomo-2")).toHaveLength(1);
      expect(Array.filter(calls, (call) => call.startsWith("cleanupBase:"))).toHaveLength(2);
      expect(Array.filter(calls, (call) => call.startsWith("cleanup:"))).toHaveLength(0);
      expect(calls).toContain("retractCue:memory-locomo-plus-0");

      const first = yield* readJson(fileSystem, `${outDir}/locomo-plus/locomo-plus-0.json`);
      const second = yield* readJson(fileSystem, `${outDir}/locomo-plus/locomo-plus-1.json`);

      expect(first).toMatchObject({ baseCaseId: "locomo-1" });
      expect(first.ingest).toMatchObject({ caseId: "locomo-plus-0", windows: 2 });
      expect(second.ingest).toMatchObject({ caseId: "locomo-plus-1", windows: 1 });
    }),
  );

  it.scoped("never ingests the base of a group whose every case already has an artifact", () =>
    Effect.gen(function* () {
      const { calls, exit } = yield* runBench({
        benchmark: "locomo-plus",
        cases: [
          plusCaseOf("locomo-plus-0", "locomo-1"),
          plusCaseOf("locomo-plus-1", "locomo-1"),
          plusCaseOf("locomo-plus-2", "locomo-2"),
        ],
        concurrency: 1,
        seed: [
          ["locomo-plus-0", 0.1],
          ["locomo-plus-1", 0.1],
        ],
      });

      expect(Exit.isSuccess(exit)).toBe(true);
      expect(calls).not.toContain("prepareBase:locomo-1");
      expect(calls).toContain("prepareBase:locomo-2");
      expect(Array.filter(calls, (call) => call.startsWith("cleanupBase:"))).toHaveLength(1);
    }),
  );

  it.scoped("runs case groups concurrently up to the requested concurrency", () =>
    Effect.gen(function* () {
      const { calls, exit } = yield* runBench({
        barrierWidth: 3,
        cases: [
          benchCaseOf({ caseId: "locomo-1" }),
          benchCaseOf({ caseId: "locomo-2" }),
          benchCaseOf({ caseId: "locomo-3" }),
        ],
        concurrency: 3,
      });

      expect(Exit.isSuccess(exit)).toBe(true);
      expect(Array.filter(calls, (call) => call.startsWith("alone:"))).toStrictEqual([]);
    }),
  );

  it.scoped("runs the cases of one group serially even at a high concurrency", () =>
    Effect.gen(function* () {
      const { calls, exit } = yield* runBench({
        benchmark: "locomo-plus",
        cases: [plusCaseOf("locomo-plus-0", "locomo-1"), plusCaseOf("locomo-plus-1", "locomo-1")],
        concurrency: 4,
      });
      const indexOf = (call: string) =>
        Option.getOrThrow(Array.findFirstIndex(calls, (entry) => entry === call));

      expect(Exit.isSuccess(exit)).toBe(true);
      expect(indexOf("retractCue:memory-locomo-plus-0")).toBeLessThan(
        indexOf("prepareCue:locomo-plus-1"),
      );
    }),
  );

  it.scoped("stops before the next case when the cost cap would be passed", () =>
    Effect.gen(function* () {
      const { exit, fileSystem, outDir, written } = yield* runBench({
        capUsd: 1,
        cases: [benchCaseOf({ caseId: "locomo-1" }), benchCaseOf({ caseId: "locomo-2" })],
        concurrency: 1,
        ingestCostUsd: 0.9,
      });

      expect(Exit.isFailure(exit)).toBe(true);
      expect(written).toContain("STOPPED.json");
      expect(written).not.toContain("locomo-2.json");

      const stop = yield* readJson(fileSystem, `${outDir}/locomo/STOPPED.json`);

      expect(stop).toMatchObject({
        kind: "cost_cap",
        casesCompleted: 1,
        nextCaseId: "locomo-2",
        capUsd: 1,
      });
    }),
  );

  it.scoped("stops every group still to start once one fiber passes the cost cap", () =>
    Effect.gen(function* () {
      const { exit, fileSystem, outDir, written } = yield* runBench({
        capUsd: 1,
        cases: [
          benchCaseOf({ caseId: "locomo-1" }),
          benchCaseOf({ caseId: "locomo-2" }),
          benchCaseOf({ caseId: "locomo-3" }),
          benchCaseOf({ caseId: "locomo-4" }),
        ],
        concurrency: 2,
        ingestCostUsd: 0.9,
      });

      expect(Exit.isFailure(exit)).toBe(true);
      expect(written).toContain("STOPPED.json");
      expect(written).not.toContain("locomo-3.json");
      expect(written).not.toContain("locomo-4.json");

      const stop = yield* readJson(fileSystem, `${outDir}/locomo/STOPPED.json`);

      expect(stop).toMatchObject({ kind: "cost_cap", casesCompleted: 2 });
      expect(["locomo-3", "locomo-4"]).toContain(String(stop.nextCaseId));
    }),
  );

  it.scoped("counts the cost of the artifacts an interrupted run already wrote", () =>
    Effect.gen(function* () {
      const { calls, exit, fileSystem, outDir } = yield* runBench({
        capUsd: 12,
        cases: [benchCaseOf({ caseId: "locomo-1" })],
        seed: [["locomo-0", 10]],
      });

      expect(Exit.isFailure(exit)).toBe(true);
      expect(calls).not.toContain("prepare:locomo-1");

      const stop = yield* readJson(fileSystem, `${outDir}/locomo/STOPPED.json`);

      expect(stop).toMatchObject({ kind: "cost_cap", nextCaseId: "locomo-1", spentUsd: 10 });
    }),
  );

  it.scoped("writes no artifact for the case whose ingestion tripped the halt", () =>
    Effect.gen(function* () {
      const { exit, fileSystem, outDir, written } = yield* runBench({
        cases: [benchCaseOf({ caseId: "locomo-1" }), benchCaseOf({ caseId: "locomo-2" })],
        concurrency: 1,
        haltOnCaseId: "locomo-1",
      });

      expect(Exit.isFailure(exit)).toBe(true);
      expect(written).not.toContain("locomo-1.json");
      expect(written).not.toContain("locomo-2.json");

      const stop = yield* readJson(fileSystem, `${outDir}/locomo/STOPPED.json`);

      expect(stop).toMatchObject({ kind: "halt", casesCompleted: 0, nextCaseId: "locomo-1" });
      expect(String(stop.reason)).toContain("usage_limit");
    }),
  );

  it.scoped("refuses to start when the judge model is not pinned", () =>
    Effect.gen(function* () {
      const { calls, exit } = yield* runBench({
        cases: [benchCaseOf({ caseId: "locomo-1" })],
        judgeModel: false,
      });

      expect(calls).toStrictEqual([]);
      expect(
        Option.getOrThrow(Exit.isFailure(exit) ? Option.some(String(exit.cause)) : Option.none()),
      ).toContain("AI_MEMORY_JUDGE_MODEL");
    }),
  );

  it.scoped("clears the stop file a previous run left before it starts the groups", () =>
    Effect.gen(function* () {
      const { exit, written } = yield* runBench({
        cases: [benchCaseOf({ caseId: "locomo-1" })],
        stopped: true,
      });

      expect(Exit.isSuccess(exit)).toBe(true);
      expect(written).toStrictEqual(["locomo-1.json"]);
    }),
  );

  it.scoped("counts only the artifacts of the benchmark it is running", () =>
    Effect.gen(function* () {
      const { calls, exit, written } = yield* runBench({
        capUsd: 12,
        cases: [benchCaseOf({ caseId: "locomo-1" })],
        otherSeed: [["workplace", "workplace-0", 10]],
      });

      expect(Exit.isSuccess(exit)).toBe(true);
      expect(calls).toContain("prepare:locomo-1");
      expect(written).toStrictEqual(["locomo-1.json"]);
    }),
  );

  it.scoped("cleans the scratch organisation up once when the answer step fails", () =>
    Effect.gen(function* () {
      const { calls, exit } = yield* runBench({
        cases: [benchCaseOf({ caseId: "locomo-1" })],
        dieOnCaseId: "locomo-1",
      });

      expect(Exit.isFailure(exit)).toBe(true);
      expect(Array.filter(calls, (call) => call === "cleanup:org-locomo-1")).toHaveLength(1);
    }),
  );

  it.scoped("cleans the scratch organisation up once when an ingest window fails", () =>
    Effect.gen(function* () {
      const { calls, exit } = yield* runBench({
        cases: [benchCaseOf({ caseId: "locomo-1" })],
        dieOnIngestCaseId: "locomo-1",
      });

      expect(Exit.isFailure(exit)).toBe(true);
      expect(Array.filter(calls, (call) => call === "cleanup:org-locomo-1")).toHaveLength(1);
    }),
  );

  it.scoped("retracts the cue and cleans the base up when a step fails mid-case", () =>
    Effect.gen(function* () {
      const { calls, exit } = yield* runBench({
        benchmark: "locomo-plus",
        cases: [plusCaseOf("locomo-plus-0", "locomo-1")],
        concurrency: 1,
        dieOnCaseId: "locomo-plus-0",
      });

      expect(Exit.isFailure(exit)).toBe(true);
      expect(
        Array.filter(calls, (call) => call === "retractCue:memory-locomo-plus-0"),
      ).toHaveLength(1);
      expect(calls).toContain("cleanupBase:locomo-1");
    }),
  );

  it.scoped("retracts the cue once when an ingest window fails", () =>
    Effect.gen(function* () {
      const { calls, exit } = yield* runBench({
        benchmark: "locomo-plus",
        cases: [plusCaseOf("locomo-plus-0", "locomo-1")],
        concurrency: 1,
        dieOnIngestCaseId: "locomo-plus-0",
      });

      expect(Exit.isFailure(exit)).toBe(true);
      expect(Array.filter(calls, (call) => call.startsWith("retractCue:"))).toStrictEqual([
        "retractCue:",
      ]);
      expect(calls).toContain("cleanupBase:locomo-1");
    }),
  );

  it.scoped("takes only the first cases when a limit is given", () =>
    Effect.gen(function* () {
      const { calls, written } = yield* runBench({
        cases: [benchCaseOf({ caseId: "locomo-1" }), benchCaseOf({ caseId: "locomo-2" })],
        limit: 1,
      });

      expect(written).toStrictEqual(["locomo-1.json"]);
      expect(calls).not.toContain("prepare:locomo-2");
    }),
  );
});
