import type {
  ProductionExtractRecord,
  ProductionGateRecord,
  ProductionKindReport,
  ProductionWindow,
} from "#evals/memory/production/schemas";
import { describe, expect, it } from "@effect/vitest";
import { Array, Option } from "effect";
import { productionGateReport } from "#evals/memory/production/gateReport";

const EMPTY_DISTRIBUTION = { count: 0, min: null, p50: null, p90: null, max: null, mean: null };

const window = (id: string, sourceKind: ProductionWindow["sourceKind"]) => ({ id, sourceKind });

const gate = (windowId: string, probability: number | null): ProductionGateRecord => ({
  windowId,
  sourceKind: "coding_session",
  model: "jev",
  questionsVersion: "q1",
  probability,
  answers: null,
  usage: { inputTokens: 100, outputTokens: 1 },
  durationMs: 10,
  error: probability === null ? "TypeSafeRequestError" : null,
  writtenAt: "2026-10-12T00:00:00.000Z",
});

const label = (
  windowId: string,
  memoryCount: number,
): Pick<ProductionExtractRecord, "windowId" | "memoryCount" | "error"> => ({
  windowId,
  memoryCount,
  error: null,
});

const kind = (
  sourceKind: ProductionKindReport["sourceKind"],
  poolWindows: number,
  poolNonEmpty: number,
  estimatedCallsInPeriod: number,
): ProductionKindReport => ({
  sourceKind,
  tracesListed: estimatedCallsInPeriod,
  errorsExcluded: 0,
  quota: 4,
  slicesFetched: 0,
  tracesFetched: 4,
  missingContent: 0,
  undecoded: [],
  ownerExcluded: 0,
  poolWindows,
  poolNonEmpty,
  poolConstituents: EMPTY_DISTRIBUTION,
  poolNewMessageChars: EMPTY_DISTRIBUTION,
  windows: 4,
  nonEmptyWindows: 2,
  emptyWindows: 2,
  distinctOwners: 1,
  estimatedCallsInPeriod,
});

describe("productionGateReport", () => {
  const report = productionGateReport({
    defaultThreshold: () => 0.5,
    extracts: (probability, threshold) => probability >= threshold,
    gateRecords: [
      gate("c1", 0.9),
      gate("c2", 0.8),
      gate("c3", 0.1),
      gate("c4", null),
      gate("x1", 0.7),
      gate("x2", 0.2),
    ],
    kinds: [kind("coding_session", 10, 2, 300), kind("connector", 10, 5, 100)],
    labelRecords: [label("c1", 2), label("c2", 1), label("c3", 0), label("x1", 1), label("x2", 0)],
    windows: [
      window("c1", "coding_session"),
      window("c2", "coding_session"),
      window("c3", "coding_session"),
      window("c4", "coding_session"),
      window("x1", "connector"),
      window("x2", "connector"),
      window("x3", "connector"),
    ],
  });

  it("keeps integrity counts apart from the scores", () => {
    expect(report.integrity).toStrictEqual({
      windows: 7,
      gateRecords: 6,
      gateFailures: 1,
      missingGate: 1,
      unlabelled: 2,
      observed: 5,
    });
  });

  it("recommends a threshold per kind and reweights by the natural positive share", () => {
    const coding = Array.findFirst(
      report.byKind,
      ({ sourceKind }) => sourceKind === "coding_session",
    );

    expect(
      Option.getOrNull(Option.flatMapNullable(coding, ({ recommended }) => recommended?.threshold)),
    ).toBe(0.8);
    expect(
      Option.getOrNull(
        Option.flatMapNullable(coding, ({ recommended }) => recommended?.weightedCallReduction),
      ),
    ).toBeCloseTo(0.8);
  });

  it("weights the overall reduction by each kind's estimated calls", () => {
    expect(report.overall.weightedCallReductionAtRecommended).toBeCloseTo(
      (300 * 0.8 + 100 * 0.5) / 400,
    );
  });
});
