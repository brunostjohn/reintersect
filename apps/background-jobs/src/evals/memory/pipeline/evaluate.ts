import type { MemoryExtractionWire } from "@reintersect/agent-memory";
import type { AiModelProvider } from "@reintersect/effect/services";
import type { MemoryEvalFixture } from "#evals/memory/extraction/types";
import type { MemoryEvalHalt, MemoryEvalHaltReason } from "#evals/memory/runs/halt";
import type { MemoryEvalModelCallBudget } from "#evals/memory/runs/modelCallBudget";
import type { MemoryEvalUsage } from "#evals/memory/runs/usage";
import type { EvalProgress } from "#evals/progress";
import type {
  MemoryModelCallRecord,
  MemoryModelRoute,
  MemoryModelRouteKind,
  MemorySubscriptionFallbackReason,
} from "#memory/types";
import {
  decodeMemoryExtraction,
  EXTRACTION_PROMPT_VERSION,
  projectMemorySource,
} from "@reintersect/agent-memory";
import { Array, Clock, Effect, Either, Option } from "effect";
import { producedMemoryViews } from "#evals/memory/extraction/assertionSupport";
import { failedMemoryEvaluation, scoreMemoryExtraction } from "#evals/memory/extraction/assertions";
import {
  MEMORY_EVAL_NO_HALT,
  memoryEvalHaltReason,
  memoryEvalUsageLimitFallback,
} from "#evals/memory/runs/halt";
import {
  MEMORY_EVAL_ZERO_USAGE,
  memoryEvalModelUsage,
  memoryEvalUsageFromCalls,
} from "#evals/memory/runs/usage";
import { withEvalCaseTrace } from "#evals/observability";
import { attemptMemoryExtraction } from "#memory/extractionGeneration";

const MEMORY_EVAL_DEFAULT_ROUTE: MemoryModelRoute = { kind: "openrouter" };

const memoryEvalClock = (fixture: MemoryEvalFixture) =>
  new Date(`${fixture.source.currentDate}T00:00:00.000Z`);

export interface DecodeMemoryFixtureWireOptions {
  readonly fixture: MemoryEvalFixture;
  readonly wire: MemoryExtractionWire;
}

export const decodeMemoryFixtureWire = ({ fixture, wire }: DecodeMemoryFixtureWireOptions) => {
  const { identities, registry } = projectMemorySource(fixture.source);

  return decodeMemoryExtraction({
    wire,
    source: fixture.source,
    registry,
    identities,
    mode: fixture.source.mode,
    now: memoryEvalClock(fixture),
  });
};

export const describeMemoryIssues = (
  issues: ReadonlyArray<{
    readonly code: string;
    readonly severity: string;
    readonly path: ReadonlyArray<string | number>;
  }>,
) =>
  Array.map(issues, (issue) => ({
    code: issue.code,
    severity: issue.severity,
    path: Array.join(Array.map(issue.path, String), "."),
  }));

export interface MemoryEvalCallRecord {
  readonly call: "initial" | "repair";
  readonly route: MemoryModelRouteKind;
  readonly provider: AiModelProvider;
  readonly model: string;
  readonly durationMs: number;
  readonly fallbackReason: MemorySubscriptionFallbackReason | null;
  readonly usage: MemoryEvalUsage;
}

export type MemoryEvalRouteIntegrity = "native" | "fallback";

const memoryEvalCallRecords = (
  calls: ReadonlyArray<MemoryModelCallRecord>,
): ReadonlyArray<MemoryEvalCallRecord> =>
  Array.map(calls, (record) => ({
    call: record.call,
    route: record.route,
    provider: record.provider,
    model: record.model,
    durationMs: record.durationMs,
    fallbackReason: record.fallbackReason ?? null,
    usage: memoryEvalModelUsage(record.usage, record.costUsd),
  }));

const memoryEvalRouteIntegrity = (
  requested: MemoryModelRouteKind,
  calls: ReadonlyArray<MemoryEvalCallRecord>,
): MemoryEvalRouteIntegrity =>
  Array.some(calls, (record) => record.route !== requested || record.fallbackReason !== null)
    ? "fallback"
    : "native";

const memoryEvalRouteProvider = (route: MemoryModelRoute) =>
  route.kind === "subscription" ? route.modelProvider : "OpenRouter";

interface FailedMemoryFixtureOptions {
  readonly fixture: MemoryEvalFixture;
  readonly route: MemoryModelRouteKind;
  readonly elapsedMs: number;
  readonly error: string;
  readonly haltedBeforeCall: boolean;
}

const failedMemoryFixtureResult = ({
  fixture,
  route,
  elapsedMs,
  error,
  haltedBeforeCall,
}: FailedMemoryFixtureOptions) => ({
  fixture: fixture.name,
  critical: fixture.expectation.critical,
  elapsedMs,
  status: "failed" as const,
  route,
  provider: null,
  routeIntegrity: "native" as const,
  model: null,
  promptVersion: EXTRACTION_PROMPT_VERSION,
  reasoningEffort: null,
  repairAttempted: false,
  modelDurationMs: null,
  calls: Array.empty<MemoryEvalCallRecord>(),
  usage: MEMORY_EVAL_ZERO_USAGE,
  haltedBeforeCall,
  error,
  evaluation: failedMemoryEvaluation(fixture),
});

const haltedFixtureError = (reason: MemoryEvalHaltReason) =>
  `halted: ${reason.kind}: ${reason.message}`;

export interface ExecuteMemoryExtractionFixtureOptions {
  readonly fixture: MemoryEvalFixture;
  readonly budget: MemoryEvalModelCallBudget;
  readonly progress: EvalProgress;
  readonly route?: MemoryModelRoute;
  readonly halt?: MemoryEvalHalt;
}

export const executeMemoryExtractionFixture = Effect.fn("evals.memory.extraction.executeFixture")(
  function* ({
    fixture,
    budget,
    progress,
    route = MEMORY_EVAL_DEFAULT_ROUTE,
    halt = MEMORY_EVAL_NO_HALT,
  }: ExecuteMemoryExtractionFixtureOptions) {
    const halted = yield* halt.check;

    if (Option.isSome(halted)) {
      yield* progress.step(fixture.name);

      return failedMemoryFixtureResult({
        fixture,
        route: route.kind,
        elapsedMs: 0,
        error: haltedFixtureError(halted.value),
        haltedBeforeCall: true,
      });
    }

    const startedAt = yield* Clock.currentTimeMillis;
    const attempted = yield* budget
      .withPermit(
        attemptMemoryExtraction({
          now: memoryEvalClock(fixture),
          route,
          source: fixture.source,
        }).pipe(withEvalCaseTrace(fixture.name)),
      )
      .pipe(Effect.either);

    yield* progress.step(fixture.name);
    const completedAt = yield* Clock.currentTimeMillis;

    if (Either.isLeft(attempted)) {
      yield* Option.match(memoryEvalHaltReason(attempted.left), {
        onNone: () => Effect.void,
        onSome: halt.signal,
      });

      return failedMemoryFixtureResult({
        fixture,
        route: route.kind,
        elapsedMs: completedAt - startedAt,
        error: String(attempted.left),
        haltedBeforeCall: false,
      });
    }

    const result = attempted.right;
    const calls = memoryEvalCallRecords(result.calls);

    if (Array.some(calls, (record) => record.fallbackReason === "usage_limit")) {
      yield* halt.signal(memoryEvalUsageLimitFallback(memoryEvalRouteProvider(route)));
    }

    return {
      fixture: fixture.name,
      critical: fixture.expectation.critical,
      elapsedMs: completedAt - startedAt,
      status: "completed" as const,
      route: route.kind,
      provider: result.provider,
      routeIntegrity: memoryEvalRouteIntegrity(route.kind, calls),
      model: result.model,
      promptVersion: result.promptVersion,
      reasoningEffort: result.reasoningEffort ?? null,
      repairAttempted: result.repairAttempted,
      modelDurationMs: Array.reduce(calls, 0, (total, record) => total + record.durationMs),
      calls,
      usage: memoryEvalUsageFromCalls(result.calls),
      wire: result.wire,
      produced: producedMemoryViews({ source: fixture.source, decoded: result.decoded }),
      dropped: result.decoded.dropped,
      issues: describeMemoryIssues(result.decoded.issues),
      evaluation: scoreMemoryExtraction({
        source: fixture.source,
        expectation: fixture.expectation,
        gold: fixture.gold,
        wire: result.wire,
        decoded: result.decoded,
      }),
    };
  },
);

export type MemoryExtractionResult = Effect.Effect.Success<
  ReturnType<typeof executeMemoryExtractionFixture>
>;
