import type { MemoryBenchCaseGroup } from "#evals/memory/bench/groups";
import type { MemoryBenchBase } from "#evals/memory/bench/ingest/index";
import type { MemoryBenchStopDraft } from "#evals/memory/bench/runArtifact";
import type { MemoryBenchCaseBase } from "#evals/memory/bench/runCase";
import type { MemoryBenchRunContext } from "#evals/memory/bench/steps";
import type { MemoryBenchmarkCase } from "#evals/memory/bench/types";
import { FileSystem } from "@effect/platform";
import { Array, Effect, Option, Ref } from "effect";
import { memoryBenchMeanScore } from "#evals/memory/bench/report";
import { memoryBenchCasePath, writeMemoryBenchArtifact } from "#evals/memory/bench/runArtifact";
import { memoryBenchCaseCostUsd, runMemoryBenchCase } from "#evals/memory/bench/runCase";

export interface MemoryBenchRunState {
  readonly completed: ReadonlyArray<string>;
  readonly skipped: ReadonlyArray<string>;
  readonly stop: Option.Option<MemoryBenchStopDraft>;
}

export const MEMORY_BENCH_INITIAL_RUN_STATE: MemoryBenchRunState = {
  completed: Array.empty<string>(),
  skipped: Array.empty<string>(),
  stop: Option.none(),
};

interface MemoryBenchStopOptions<R> {
  readonly context: MemoryBenchRunContext<R>;
  readonly nextCaseId: string | null;
  readonly state: MemoryBenchRunState;
}

export const memoryBenchStop = Effect.fn("evals.memory.bench.run.stop")(function* <R>({
  context,
  nextCaseId,
  state,
}: MemoryBenchStopOptions<R>) {
  const halted = yield* context.halt.check;
  const totals = yield* context.costCap.totals;
  const draft = {
    benchmark: context.benchmark,
    capUsd: context.capUsd,
    casesCompleted: state.completed.length,
    nextCaseId,
    spentUsd: totals.costUsd,
    tier: context.tier,
  };

  if (Option.isSome(halted)) {
    return Option.some<MemoryBenchStopDraft>({
      ...draft,
      kind: "halt",
      reason: `${halted.value.kind} on ${halted.value.provider}: ${halted.value.message}`,
    });
  }

  return Option.map(
    yield* context.costCap.stop,
    (reason): MemoryBenchStopDraft => ({ ...draft, kind: "cost_cap", reason }),
  );
});

interface MemoryBenchStepOptions<R> {
  readonly baseRef: Ref.Ref<Option.Option<MemoryBenchBase>>;
  readonly benchCase: MemoryBenchmarkCase;
  readonly context: MemoryBenchRunContext<R>;
  readonly group: MemoryBenchCaseGroup;
  readonly state: Ref.Ref<MemoryBenchRunState>;
}

interface CaseBaseOptions<R> extends Omit<MemoryBenchStepOptions<R>, "group" | "state"> {
  readonly baseCaseId: string;
}

const caseBase = Effect.fn("evals.memory.bench.run.base")(function* <R>({
  baseCaseId,
  baseRef,
  benchCase,
  context,
}: CaseBaseOptions<R>) {
  const held = yield* Ref.get(baseRef);

  return yield* Option.match(held, {
    onNone: () =>
      context.steps
        .prepareBase({
          baseCaseId,
          benchCase,
          budget: context.budget,
          cache: context.cache,
          halt: context.halt,
          route: context.route,
        })
        .pipe(
          Effect.tap((prepared) => Ref.set(baseRef, Option.some(prepared))),
          Effect.map((prepared): MemoryBenchCaseBase => ({ base: prepared, prepared: true })),
        ),
    onSome: (prepared) => Effect.succeed<MemoryBenchCaseBase>({ base: prepared, prepared: false }),
  });
});

const memoryBenchStep = Effect.fn("evals.memory.bench.run.step")(function* <R>({
  baseRef,
  benchCase,
  context,
  group,
  state,
}: MemoryBenchStepOptions<R>) {
  const fileSystem = yield* FileSystem.FileSystem;

  const current = yield* Ref.get(state);

  if (Option.isSome(current.stop)) return;

  const artifactPath = yield* memoryBenchCasePath({
    benchmark: benchCase.benchmark,
    caseId: benchCase.caseId,
    outDir: context.outDir,
  });

  if (yield* fileSystem.exists(artifactPath)) {
    yield* context.progress.step(`${benchCase.caseId} skip`);
    yield* Ref.update(state, (value) => ({
      ...value,
      skipped: Array.append(value.skipped, benchCase.caseId),
    }));

    return;
  }

  const stop = yield* memoryBenchStop({ context, nextCaseId: benchCase.caseId, state: current });

  if (Option.isSome(stop)) {
    yield* Ref.update(state, (value) => ({
      ...value,
      stop: Option.orElse(value.stop, () => stop),
    }));

    return;
  }

  const base = yield* Option.match(Option.fromNullable(group.baseCaseId), {
    onNone: () => Effect.succeedNone,
    onSome: (baseCaseId) => Effect.asSome(caseBase({ baseCaseId, baseRef, benchCase, context })),
  });
  const result = yield* runMemoryBenchCase({ base, benchCase, context });
  const costUsd = memoryBenchCaseCostUsd(result);
  const halted = yield* context.halt.check;

  if (Option.isSome(halted)) {
    yield* context.costCap.record(costUsd);

    const stopped = yield* memoryBenchStop({
      context,
      nextCaseId: benchCase.caseId,
      state: current,
    });

    yield* Ref.update(state, (value) => ({
      ...value,
      stop: Option.orElse(value.stop, () => stopped),
    }));

    return;
  }

  yield* writeMemoryBenchArtifact({
    concurrency: context.concurrency,
    costUsd,
    outDir: context.outDir,
    result,
    route: context.routeLabel,
    tier: context.tier,
  });
  yield* context.costCap.record(costUsd);
  yield* Ref.update(state, (value) => ({
    ...value,
    completed: Array.append(value.completed, benchCase.caseId),
  }));

  const totals = yield* context.costCap.totals;
  const meanScore = memoryBenchMeanScore(result.judgements);

  yield* context.progress.step(
    `${benchCase.caseId} questions=${result.answers.length} score=${meanScore === null ? "-" : meanScore.toFixed(3)} calls=${result.ingest.extractionCalls} cacheHits=${result.ingest.cacheHits} spentUsd=${totals.costUsd.toFixed(4)}`,
  );
});

export interface RunMemoryBenchGroupOptions<R> {
  readonly context: MemoryBenchRunContext<R>;
  readonly group: MemoryBenchCaseGroup;
  readonly state: Ref.Ref<MemoryBenchRunState>;
}

export const runMemoryBenchGroup = Effect.fn("evals.memory.bench.run.group")(function* <R>({
  context,
  group,
  state,
}: RunMemoryBenchGroupOptions<R>) {
  const baseRef = yield* Ref.make(Option.none<MemoryBenchBase>());
  const cleanupHeldBase = Ref.get(baseRef).pipe(
    Effect.flatMap(
      Option.match({
        onNone: () => Effect.void,
        onSome: (prepared) => context.steps.cleanupBase({ base: prepared }),
      }),
    ),
    Effect.orDie,
  );

  yield* Effect.forEach(
    group.cases,
    (benchCase) => memoryBenchStep({ baseRef, benchCase, context, group, state }),
    { discard: true },
  ).pipe(Effect.ensuring(cleanupHeldBase));
});
