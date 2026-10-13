import type { MemoryExtractionSourceKind } from "@reintersect/agent-memory";
import type { DecodedProductionTraces } from "#evals/memory/production/decodeTraces";
import type { ProductionWindow } from "#evals/memory/production/schemas";
import type {
  ProductionAmbiguousJoin,
  ProductionChain,
  ProductionSplitReason,
  ProductionTimeRange,
  ProductionTraceMetadata,
} from "#evals/memory/production/types";
import type { EvalProgress } from "#evals/progress";
import { Array, Effect, Option } from "effect";
import { chainProductionTraces } from "#evals/memory/production/chain";
import {
  combineDecodedTraces,
  decodeProductionTraces,
  EMPTY_DECODED_TRACES,
} from "#evals/memory/production/decodeTraces";
import { mergeProductionChain } from "#evals/memory/production/merge";
import { fetchProductionCounts, fetchProductionPayloads } from "#evals/memory/production/posthog";
import { dropProductionReextractions } from "#evals/memory/production/reextractions";
import { productionSlices, seededOrder, stratifiedOrder } from "#evals/memory/production/sample";
import {
  mergedProductionWindow,
  unchainedProductionWindow,
} from "#evals/memory/production/windows";

const UNCHAINED_POOL_FACTOR = 4;

const CODING_POOL_FACTOR = 2;

const COUNT_BATCH = 200;

const PAYLOAD_BATCH = 25;

const FETCH_CONCURRENCY = 2;

const traceIdsOf = (metadata: ReadonlyArray<ProductionTraceMetadata>) =>
  Array.map(metadata, ({ traceId }) => traceId);

interface FetchDecodedOptions {
  readonly metadata: ReadonlyArray<ProductionTraceMetadata>;
  readonly owner: string | null;
  readonly workspaces: ReadonlyArray<string>;
}

const fetchDecoded = Effect.fn("evals.memory.production.fetchDecoded")(function* ({
  metadata,
  owner,
  workspaces,
}: FetchDecodedOptions) {
  const payloads = yield* Effect.forEach(
    Array.chunksOf(traceIdsOf(metadata), PAYLOAD_BATCH),
    fetchProductionPayloads,
    { concurrency: FETCH_CONCURRENCY },
  );

  return decodeProductionTraces({
    metadata,
    owner,
    payloads: Array.flatten(payloads),
    workspaces,
  });
});

export interface ProductionKindExport {
  readonly sourceKind: MemoryExtractionSourceKind;
  readonly selected: ReadonlyArray<ProductionWindow>;
  readonly poolMemoryCounts: ReadonlyArray<number>;
  readonly poolSplitReasons: ReadonlyArray<ProductionSplitReason>;
  readonly poolWindows: ReadonlyArray<ProductionWindow>;
  readonly decoded: DecodedProductionTraces;
  readonly slicesFetched: number;
  readonly chains: ReadonlyArray<ProductionChain>;
  readonly ambiguousJoins: ReadonlyArray<ProductionAmbiguousJoin>;
  readonly reextractionsDropped: ReadonlyArray<string>;
}

export interface ExportKindOptions {
  readonly metadata: ReadonlyArray<ProductionTraceMetadata>;
  readonly owner: string | null;
  readonly progress: EvalProgress;
  readonly quota: number;
  readonly seed: string;
  readonly sourceKind: MemoryExtractionSourceKind;
  readonly workspaces: ReadonlyArray<string>;
}

interface UnchainedState {
  readonly next: number;
  readonly decoded: DecodedProductionTraces;
}

const UNCHAINED_START: UnchainedState = { next: 0, decoded: EMPTY_DECODED_TRACES };

export const exportUnchainedKind = Effect.fn("evals.memory.production.exportUnchained")(function* ({
  metadata,
  owner,
  progress,
  quota,
  seed,
  sourceKind,
  workspaces,
}: ExportKindOptions) {
  const pool = Array.take(
    seededOrder({ items: metadata, key: ({ traceId }) => traceId, seed }),
    quota * UNCHAINED_POOL_FACTOR,
  );
  const counts = Array.flatten(
    yield* Effect.forEach(Array.chunksOf(traceIdsOf(pool), COUNT_BATCH), fetchProductionCounts, {
      concurrency: FETCH_CONCURRENCY,
    }),
  );
  const labelled = Array.filter(counts, ({ hasMemories }) => hasMemories);
  const memoryCountById = new Map(
    Array.map(labelled, ({ traceId, memoryCount }) => [traceId, memoryCount] as const),
  );
  const ordered = stratifiedOrder<ProductionTraceMetadata>({
    items: Array.filter(pool, ({ traceId }) => memoryCountById.has(traceId)),
    key: ({ traceId }) => traceId,
    positive: ({ traceId }) => (memoryCountById.get(traceId) ?? 0) > 0,
    seed,
  });
  const fetched = yield* Effect.iterate(UNCHAINED_START, {
    while: ({ next, decoded }) => decoded.traces.length < quota && next < ordered.length,
    body: ({ next, decoded }) => {
      const batch = Array.take(
        Array.drop(ordered, next),
        Math.min(PAYLOAD_BATCH, quota - decoded.traces.length),
      );

      return Effect.map(
        fetchDecoded({ metadata: batch, owner, workspaces }),
        (more): UnchainedState => ({
          next: next + batch.length,
          decoded: combineDecodedTraces(decoded, more),
        }),
      );
    },
  });
  const selected = Array.map(fetched.decoded.traces, unchainedProductionWindow);

  yield* progress.note(
    `${sourceKind}: ${selected.length} windows from a pool of ${pool.length}, ${fetched.decoded.workspaceExcluded} traces from other workspaces dropped unwritten`,
  );

  return {
    sourceKind,
    selected,
    poolMemoryCounts: Array.map(labelled, ({ memoryCount }) => memoryCount),
    poolSplitReasons: Array.map(selected, () => "unchained" as const),
    poolWindows: selected,
    decoded: fetched.decoded,
    slicesFetched: 0,
    chains: [],
    ambiguousJoins: [],
    reextractionsDropped: [],
  } satisfies ProductionKindExport;
});

export interface ExportCodingKindOptions extends ExportKindOptions {
  readonly range: ProductionTimeRange;
  readonly sliceHours: number;
}

interface CodingState {
  readonly slicesFetched: number;
  readonly decoded: DecodedProductionTraces;
  readonly windows: ReadonlyArray<ProductionWindow>;
  readonly chains: ReadonlyArray<ProductionChain>;
  readonly ambiguousJoins: ReadonlyArray<ProductionAmbiguousJoin>;
  readonly reextractionsDropped: ReadonlyArray<string>;
}

const CODING_START: CodingState = {
  slicesFetched: 0,
  decoded: EMPTY_DECODED_TRACES,
  windows: [],
  chains: [],
  ambiguousJoins: [],
  reextractionsDropped: [],
};

const windowsOfChains = (chains: ReadonlyArray<ProductionChain>) =>
  Array.flatMap(chains, (chain) =>
    Array.map(mergeProductionChain(chain), (group) => mergedProductionWindow({ chain, group })),
  );

export const exportCodingKind = Effect.fn("evals.memory.production.exportCoding")(function* ({
  metadata,
  owner,
  progress,
  quota,
  range,
  seed,
  sliceHours,
  sourceKind,
  workspaces,
}: ExportCodingKindOptions) {
  const slices = productionSlices({ range, sliceHours, seed });
  const target = quota * CODING_POOL_FACTOR;

  const fetched = yield* Effect.iterate(CODING_START, {
    while: (state) => state.windows.length < target && state.slicesFetched < slices.length,
    body: (state) => {
      const slice = Option.getOrElse(Array.get(slices, state.slicesFetched), () => range);
      const sliceMetadata = Array.filter(
        metadata,
        ({ atMs }) => atMs >= slice.startMs && atMs < slice.endMs,
      );

      return fetchDecoded({ metadata: sliceMetadata, owner, workspaces }).pipe(
        Effect.map((decoded): CodingState => {
          const deduplicated = dropProductionReextractions(decoded.traces);
          const chaining = chainProductionTraces(deduplicated.kept);

          return {
            slicesFetched: state.slicesFetched + 1,
            decoded: combineDecodedTraces(state.decoded, decoded),
            windows: Array.appendAll(state.windows, windowsOfChains(chaining.chains)),
            chains: Array.appendAll(state.chains, chaining.chains),
            ambiguousJoins: Array.appendAll(state.ambiguousJoins, chaining.ambiguousJoins),
            reextractionsDropped: Array.appendAll(state.reextractionsDropped, deduplicated.dropped),
          };
        }),
        Effect.tap((next) =>
          progress.note(
            `${sourceKind}: slice ${next.slicesFetched} held ${sliceMetadata.length} traces, ${next.windows.length} merged windows so far, ${next.decoded.workspaceExcluded} traces from other workspaces dropped unwritten`,
          ),
        ),
      );
    },
  });
  const selected = Array.take(
    stratifiedOrder({
      items: fetched.windows,
      key: ({ id }) => id,
      positive: ({ originalMemoryCount }) => originalMemoryCount > 0,
      seed,
    }),
    quota,
  );

  return {
    sourceKind,
    selected,
    poolMemoryCounts: Array.map(fetched.windows, ({ originalMemoryCount }) => originalMemoryCount),
    poolSplitReasons: Array.map(fetched.windows, ({ splitReason }) => splitReason),
    poolWindows: fetched.windows,
    decoded: fetched.decoded,
    slicesFetched: fetched.slicesFetched,
    chains: fetched.chains,
    ambiguousJoins: fetched.ambiguousJoins,
    reextractionsDropped: fetched.reextractionsDropped,
  } satisfies ProductionKindExport;
});
