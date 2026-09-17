import type { MemoryScope, MemorySupersession } from "@reintersect/agent-memory";
import type {
  MemoryBenchCachedExtraction,
  MemoryBenchExtractionCache,
  MemoryBenchExtractionCacheKey,
} from "#evals/memory/bench/ingest/cache";
import type { MemoryBenchScratch } from "#evals/memory/bench/ingest/scratch";
import type {
  MemoryBenchIngestRecord,
  MemoryBenchmarkCase,
  MemoryBenchSession,
} from "#evals/memory/bench/types";
import type { MemoryEvalHalt } from "#evals/memory/runs/halt";
import type { MemoryEvalUsage } from "#evals/memory/runs/usage";
import type { EntityDocumentKey } from "#jobs/meilisearch/entityDocuments";
import type { MemoryModelRoute } from "#memory/types";
import {
  AgentMemory,
  decodeMemoryExtraction,
  EXTRACTION_PROMPT_VERSION,
  projectMemorySource,
} from "@reintersect/agent-memory";
import { PrismaService } from "@reintersect/database";
import { MeilisearchService } from "@reintersect/effect/services";
import { Array, Effect, HashMap, HashSet, Option, Order, pipe } from "effect";
import { memoryBenchScopes } from "#evals/memory/bench/ingest/scratch";
import {
  buildMemoryBenchSource,
  memoryBenchHandleByMemberId,
  memoryBenchMembers,
  memoryBenchRenderedEntries,
  memoryBenchSessionWindows,
  memoryBenchWindowText,
} from "#evals/memory/bench/ingest/source";
import {
  MEMORY_EVAL_NO_HALT,
  memoryEvalHaltReason,
  memoryEvalUsageLimitFallback,
} from "#evals/memory/runs/halt";
import {
  combineMemoryEvalUsage,
  MEMORY_EVAL_ZERO_USAGE,
  memoryEvalModelUsage,
  memoryEvalUsageFromCalls,
} from "#evals/memory/runs/usage";
import { entityDocumentId, loadEntityDocuments } from "#jobs/meilisearch/entityDocuments";
import { buildMemoryDocument, MEMORY_SEARCH_SELECT } from "#jobs/meilisearch/memoryDocuments";
import { existingMemorySources, memoryDedupFacts } from "#memory/existingMemories";
import { attemptMemoryExtraction } from "#memory/extractionGeneration";

const MEMORY_BENCH_DEFAULT_ROUTE: MemoryModelRoute = { kind: "openrouter" };

export interface MemoryBenchIngestBudget {
  readonly withPermit: <A, E, R>(effect: Effect.Effect<A, E, R>) => Effect.Effect<A, E, R>;
}

const MEMORY_BENCH_UNMETERED_BUDGET: MemoryBenchIngestBudget = {
  withPermit: (effect) => effect,
};

interface MemoryBenchWindowPlan {
  readonly priorSession: MemoryBenchSession | null;
  readonly window: MemoryBenchSession;
}

const windowPlans = (
  sessions: ReadonlyArray<MemoryBenchSession>,
): ReadonlyArray<MemoryBenchWindowPlan> =>
  pipe(
    sessions,
    Array.flatMap((session, index) =>
      Array.map(memoryBenchSessionWindows(session), (window) => ({
        priorSession: Option.getOrNull(Array.get(sessions, index - 1)),
        window,
      })),
    ),
  );

const orderedSessions = (benchCase: MemoryBenchmarkCase, skipSessionIds: ReadonlyArray<string>) => {
  const skipped = HashSet.fromIterable(skipSessionIds);

  return pipe(
    benchCase.sessions,
    Array.filter((session) => !HashSet.has(skipped, session.id)),
    Array.sortWith((session) => session.date.getTime(), Order.number),
  );
};

const selectedPlans = (
  plans: ReadonlyArray<MemoryBenchWindowPlan>,
  onlySessionIds: ReadonlyArray<string> | undefined,
) =>
  Option.match(Option.fromNullable(onlySessionIds), {
    onNone: () => plans,
    onSome: (ids) => {
      const kept = HashSet.fromIterable(ids);

      return Array.filter(plans, (plan) => HashSet.has(kept, plan.window.id));
    },
  });

interface ExtractBenchWindowOptions {
  readonly budget: MemoryBenchIngestBudget;
  readonly cache: MemoryBenchExtractionCache;
  readonly halt: MemoryEvalHalt;
  readonly key: MemoryBenchExtractionCacheKey;
  readonly now: Date;
  readonly route: MemoryModelRoute;
  readonly source: ReturnType<typeof buildMemoryBenchSource>;
}

const extractBenchWindow = Effect.fn("evals.memory.bench.extractWindow")(function* ({
  budget,
  cache,
  halt,
  key,
  now,
  route,
  source,
}: ExtractBenchWindowOptions) {
  const result = yield* budget.withPermit(
    attemptMemoryExtraction({ now, route, source }).pipe(
      Effect.tapError((error) =>
        Option.match(memoryEvalHaltReason(error), {
          onNone: () => Effect.void,
          onSome: halt.signal,
        }),
      ),
    ),
  );
  const extraction: MemoryBenchCachedExtraction = {
    wire: result.wire,
    model: result.model,
    provider: result.provider,
    promptVersion: result.promptVersion,
    reasoningEffort: result.reasoningEffort ?? null,
    billedTo: result.billedTo,
    fallbackReason: result.fallbackReason ?? null,
    repairAttempted: result.repairAttempted,
    usage: memoryEvalUsageFromCalls(result.calls),
    calls: Array.map(result.calls, (record) => ({
      call: record.call,
      route: record.route,
      provider: record.provider,
      model: record.model,
      reasoningEffort: record.reasoningEffort ?? null,
      durationMs: record.durationMs,
      costUsd: record.costUsd,
      fallbackReason: record.fallbackReason ?? null,
      usage: memoryEvalModelUsage(record.usage, record.costUsd),
    })),
  };

  yield* cache.put(key, extraction);

  if (extraction.fallbackReason === "usage_limit") {
    yield* halt.signal(memoryEvalUsageLimitFallback(result.provider));
  }

  return extraction;
});

interface IngestBenchWindowOptions {
  readonly benchCase: MemoryBenchmarkCase;
  readonly budget: MemoryBenchIngestBudget;
  readonly cache: MemoryBenchExtractionCache;
  readonly halt: MemoryEvalHalt;
  readonly plan: MemoryBenchWindowPlan;
  readonly route: MemoryModelRoute;
  readonly scopes: ReadonlyArray<MemoryScope>;
  readonly scratch: MemoryBenchScratch;
}

const ingestBenchWindow = Effect.fn("evals.memory.bench.ingestWindow")(function* ({
  benchCase,
  budget,
  cache,
  halt,
  plan,
  route,
  scopes,
  scratch,
}: IngestBenchWindowOptions) {
  const agentMemory = yield* AgentMemory;
  const db = yield* PrismaService;
  const meilisearch = yield* MeilisearchService;

  const entries = memoryBenchRenderedEntries({
    benchCase,
    priorSession: plan.priorSession,
    scratch,
    session: plan.window,
  });
  const groups = yield* agentMemory.findDedupCandidates({
    facts: memoryDedupFacts(entries, scopes),
    organizationId: scratch.organizationId,
  });
  const { existingMemories, memoryIds } = existingMemorySources(groups, {
    circleHandles: HashMap.empty(),
    memberHandles: memoryBenchHandleByMemberId(memoryBenchMembers(benchCase, scratch)),
    repositoryHandles: HashMap.empty(),
  });
  const source = buildMemoryBenchSource({
    benchCase,
    existingMemories,
    memoryIds,
    priorSession: plan.priorSession,
    scratch,
    session: plan.window,
  });
  const key = {
    route,
    text: memoryBenchWindowText(plan.window),
  };
  const cached = yield* cache.get(key);
  const extraction = yield* Option.match(cached, {
    onNone: () =>
      extractBenchWindow({ budget, cache, halt, key, now: plan.window.date, route, source }),
    onSome: Effect.succeed,
  });
  const { identities, registry } = projectMemorySource(source);
  const decoded = decodeMemoryExtraction({
    wire: extraction.wire,
    source,
    registry,
    identities,
    mode: source.mode,
    now: plan.window.date,
  });
  const recorded = yield* agentMemory.record({
    extractionVersion: EXTRACTION_PROMPT_VERSION,
    operations: decoded.operations,
    organizationId: scratch.organizationId,
  });
  const indexedIds = Array.dedupe([
    ...Array.map(recorded.added, ({ id }) => id),
    ...Array.map(recorded.superseded, ({ previousId }) => previousId),
  ]);
  const rows = yield* db.agentMemory.findMany({
    where: { id: { in: [...indexedIds] } },
    select: MEMORY_SEARCH_SELECT,
  });

  if (Array.isNonEmptyReadonlyArray(rows)) {
    const task = yield* meilisearch.memories.addDocuments(Array.map(rows, buildMemoryDocument));

    yield* meilisearch.waitForTask(task.taskUid);
  }

  const entityKeys = pipe(
    rows,
    Array.flatMap((row) =>
      Array.map(
        row.entities,
        ({ normalizedName }): EntityDocumentKey => ({
          organizationId: row.organizationId,
          scopeKey: row.scopeKey,
          normalizedName,
        }),
      ),
    ),
    Array.dedupeWith((left, right) => entityDocumentId(left) === entityDocumentId(right)),
  );
  const { documents } = yield* loadEntityDocuments(entityKeys);

  if (Array.isNonEmptyReadonlyArray(documents)) {
    const task = yield* meilisearch.entities.addDocuments([...documents]);

    yield* meilisearch.waitForTask(task.taskUid);
  }

  return {
    addedIds: Array.map(recorded.added, ({ id }) => id),
    cacheHit: Option.isSome(cached),
    memoriesWritten: recorded.added.length,
    model: extraction.model,
    supersessions: recorded.superseded,
    usage: Option.isSome(cached) ? MEMORY_EVAL_ZERO_USAGE : extraction.usage,
  };
});

export interface IngestMemoryBenchmarkCaseOptions {
  readonly benchCase: MemoryBenchmarkCase;
  readonly budget?: MemoryBenchIngestBudget;
  readonly cache: MemoryBenchExtractionCache;
  readonly halt?: MemoryEvalHalt;
  readonly onlySessionIds?: ReadonlyArray<string>;
  readonly route?: MemoryModelRoute;
  readonly scratch: MemoryBenchScratch;
  readonly skipSessionIds?: ReadonlyArray<string>;
}

export interface MemoryBenchIngestResult {
  readonly addedIds: ReadonlyArray<string>;
  readonly record: MemoryBenchIngestRecord;
  readonly supersessions: ReadonlyArray<MemorySupersession>;
}

interface IngestAccumulator {
  readonly addedIds: ReadonlyArray<string>;
  readonly cacheHits: number;
  readonly extractionCalls: number;
  readonly memoriesWritten: number;
  readonly model: string | null;
  readonly sessionIds: ReadonlyArray<string>;
  readonly supersessions: ReadonlyArray<MemorySupersession>;
  readonly usage: MemoryEvalUsage;
  readonly windows: number;
}

const INITIAL_ACCUMULATOR: IngestAccumulator = {
  addedIds: [],
  cacheHits: 0,
  extractionCalls: 0,
  memoriesWritten: 0,
  model: null,
  sessionIds: [],
  supersessions: [],
  usage: MEMORY_EVAL_ZERO_USAGE,
  windows: 0,
};

export const ingestMemoryBenchmarkCase = Effect.fn("evals.memory.bench.ingestCase")(function* ({
  benchCase,
  budget = MEMORY_BENCH_UNMETERED_BUDGET,
  cache,
  halt = MEMORY_EVAL_NO_HALT,
  onlySessionIds,
  route = MEMORY_BENCH_DEFAULT_ROUTE,
  scratch,
  skipSessionIds = [],
}: IngestMemoryBenchmarkCaseOptions) {
  const scopes = memoryBenchScopes(scratch);
  const plans = selectedPlans(
    windowPlans(orderedSessions(benchCase, skipSessionIds)),
    onlySessionIds,
  );
  const accumulated = yield* Effect.reduce(plans, INITIAL_ACCUMULATOR, (state, plan) =>
    Effect.gen(function* () {
      const halted = yield* halt.check;

      if (Option.isSome(halted)) return state;

      const window = yield* ingestBenchWindow({
        benchCase,
        budget,
        cache,
        halt,
        plan,
        route,
        scopes,
        scratch,
      });

      return {
        addedIds: [...state.addedIds, ...window.addedIds],
        cacheHits: state.cacheHits + (window.cacheHit ? 1 : 0),
        extractionCalls: state.extractionCalls + (window.cacheHit ? 0 : 1),
        memoriesWritten: state.memoriesWritten + window.memoriesWritten,
        model: window.model,
        sessionIds: [...state.sessionIds, plan.window.id],
        supersessions: [...state.supersessions, ...window.supersessions],
        usage: combineMemoryEvalUsage([state.usage, window.usage]),
        windows: state.windows + 1,
      };
    }),
  );

  return {
    addedIds: accumulated.addedIds,
    record: {
      caseId: benchCase.caseId,
      sessionsIngested: Array.dedupe(accumulated.sessionIds).length,
      windows: accumulated.windows,
      extractionCalls: accumulated.extractionCalls,
      cacheHits: accumulated.cacheHits,
      memoriesWritten: accumulated.memoriesWritten,
      usage: accumulated.usage,
      route: route.kind,
      model: accumulated.model,
    },
    supersessions: accumulated.supersessions,
  } satisfies MemoryBenchIngestResult;
});
