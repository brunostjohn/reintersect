import type { MemoryExtractionSourceKind } from "@reintersect/agent-memory";
import type {
  ProductionGateExtracts,
  ProductionGateObservation,
} from "#evals/memory/production/gateSweep";
import type {
  ProductionExtractRecord,
  ProductionGateRecord,
  ProductionKindReport,
  ProductionWindow,
} from "#evals/memory/production/schemas";
import { Array, Option, Order, pipe } from "effect";
import { productionRatio } from "#evals/memory/production/extractSummary";
import {
  PRODUCTION_GATE_MIN_NEGATIVE_SKIP_RATE,
  PRODUCTION_GATE_RECALL_FLOOR,
  productionGateMisses,
  productionGateRow,
  productionGateSweep,
  recommendedGateRow,
  weightedCallReduction,
  worthShippingGate,
} from "#evals/memory/production/gateSweep";
import { sumOf } from "#evals/memory/runs/latency";

interface GateSectionOptions {
  readonly defaultThreshold: number | null;
  readonly extracts: ProductionGateExtracts;
  readonly naturalPositiveShare: number | null;
  readonly observations: ReadonlyArray<ProductionGateObservation>;
}

const gateSection = ({
  defaultThreshold,
  extracts,
  naturalPositiveShare,
  observations,
}: GateSectionOptions) => {
  const sweep = productionGateSweep({ extracts, observations });
  const positives = Array.filter(observations, ({ labelMemoryCount }) => labelMemoryCount > 0);
  const atThreshold = (threshold: number) => {
    const row = productionGateRow({ extracts, observations, threshold });

    return {
      ...row,
      weightedCallReduction: weightedCallReduction({ naturalPositiveShare, row }),
      worthShipping: worthShippingGate(row),
      misses: productionGateMisses({ extracts, observations, threshold }),
    };
  };

  return {
    observed: observations.length,
    positives: positives.length,
    negatives: observations.length - positives.length,
    naturalPositiveShare,
    recommended: Option.getOrNull(
      Option.map(recommendedGateRow(sweep), ({ threshold }) => atThreshold(threshold)),
    ),
    atDefault: defaultThreshold === null ? null : atThreshold(defaultThreshold),
    sweep,
  };
};

export type ProductionGateSection = ReturnType<typeof gateSection>;

export interface ProductionGateReportOptions {
  readonly defaultThreshold: (sourceKind: MemoryExtractionSourceKind) => number;
  readonly extracts: ProductionGateExtracts;
  readonly gateRecords: ReadonlyArray<ProductionGateRecord>;
  readonly kinds: ReadonlyArray<ProductionKindReport>;
  readonly labelRecords: ReadonlyArray<
    Pick<ProductionExtractRecord, "windowId" | "memoryCount" | "error">
  >;
  readonly windows: ReadonlyArray<Pick<ProductionWindow, "id" | "sourceKind">>;
}

const naturalShareOf = (kind: ProductionKindReport | undefined) =>
  kind === undefined ? null : productionRatio(kind.poolNonEmpty, kind.poolWindows);

export const productionGateReport = ({
  defaultThreshold,
  extracts,
  gateRecords,
  kinds,
  labelRecords,
  windows,
}: ProductionGateReportOptions) => {
  const labels = new Map(
    Array.filterMap(labelRecords, (record) =>
      record.error === null ? Option.some([record.windowId, record] as const) : Option.none(),
    ),
  );
  const gates = new Map(Array.map(gateRecords, (record) => [record.windowId, record] as const));
  const observed = Array.filterMap(windows, (window) =>
    Option.gen(function* () {
      const gate = yield* Option.fromNullable(gates.get(window.id));
      const probability = yield* Option.fromNullable(gate.probability);
      const label = yield* Option.fromNullable(labels.get(window.id));

      return {
        sourceKind: window.sourceKind,
        observation: {
          windowId: window.id,
          probability,
          labelMemoryCount: label.memoryCount,
        } satisfies ProductionGateObservation,
      };
    }),
  );
  const kindNames = pipe(
    Array.map(observed, ({ sourceKind }) => sourceKind),
    Array.dedupe,
    Array.sort(Order.string),
  );
  const byKind = Array.map(kindNames, (sourceKind) => {
    const kind = Array.findFirst(kinds, (report) => report.sourceKind === sourceKind);

    return {
      sourceKind,
      estimatedCallsInPeriod: Option.match(kind, {
        onNone: () => 0,
        onSome: (report) => report.estimatedCallsInPeriod,
      }),
      ...gateSection({
        defaultThreshold: defaultThreshold(sourceKind),
        extracts,
        naturalPositiveShare: naturalShareOf(Option.getOrUndefined(kind)),
        observations: Array.filterMap(observed, (entry) =>
          entry.sourceKind === sourceKind ? Option.some(entry.observation) : Option.none(),
        ),
      }),
    };
  });
  const totalCalls = sumOf(byKind, ({ estimatedCallsInPeriod }) => estimatedCallsInPeriod);

  return {
    acceptance: {
      recallFloor: PRODUCTION_GATE_RECALL_FLOOR,
      minNegativeSkipRate: PRODUCTION_GATE_MIN_NEGATIVE_SKIP_RATE,
      rule: "per kind, the highest threshold whose recall on label-positive windows stays at or above the floor; below the minimum skip rate on label-negative windows the gate is not worth shipping",
    },
    integrity: {
      windows: windows.length,
      gateRecords: gateRecords.length,
      gateFailures: Array.filter(gateRecords, ({ error }) => error !== null).length,
      missingGate: Array.filter(windows, ({ id }) => !gates.has(id)).length,
      unlabelled: Array.filter(windows, ({ id }) => !labels.has(id)).length,
      observed: observed.length,
    },
    overall: {
      weightedCallReductionAtRecommended: productionRatio(
        sumOf(
          byKind,
          (kind) => kind.estimatedCallsInPeriod * (kind.recommended?.weightedCallReduction ?? 0),
        ),
        totalCalls,
      ),
      pooled: gateSection({
        defaultThreshold: null,
        extracts,
        naturalPositiveShare: null,
        observations: Array.map(observed, ({ observation }) => observation),
      }),
    },
    byKind,
  };
};

export type ProductionGateReport = ReturnType<typeof productionGateReport>;

const compactSection = (section: ProductionGateSection) => ({
  observed: section.observed,
  positives: section.positives,
  negatives: section.negatives,
  naturalPositiveShare: section.naturalPositiveShare,
  recommended:
    section.recommended === null
      ? null
      : {
          threshold: section.recommended.threshold,
          recall: section.recommended.recall,
          negativeSkipRate: section.recommended.negativeSkipRate,
          callReduction: section.recommended.callReduction,
          weightedCallReduction: section.recommended.weightedCallReduction,
          worthShipping: section.recommended.worthShipping,
          misses: section.recommended.misses,
        },
  atDefault:
    section.atDefault === null
      ? null
      : {
          threshold: section.atDefault.threshold,
          recall: section.atDefault.recall,
          negativeSkipRate: section.atDefault.negativeSkipRate,
          callReduction: section.atDefault.callReduction,
          missedPositives: section.atDefault.missedPositives,
        },
});

export const compactProductionGateReport = (report: ProductionGateReport) => ({
  acceptance: report.acceptance,
  integrity: report.integrity,
  overall: {
    weightedCallReductionAtRecommended: report.overall.weightedCallReductionAtRecommended,
    pooled: compactSection(report.overall.pooled),
  },
  byKind: Array.map(report.byKind, (kind) => ({
    sourceKind: kind.sourceKind,
    estimatedCallsInPeriod: kind.estimatedCallsInPeriod,
    ...compactSection(kind),
  })),
});
