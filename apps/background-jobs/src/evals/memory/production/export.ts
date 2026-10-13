import type { MemoryExtractionSourceKind } from "@reintersect/agent-memory";
import type { ProductionManifest, ProductionWindow } from "#evals/memory/production/schemas";
import type { ProductionTimeRange, ProductionTraceMetadata } from "#evals/memory/production/types";
import type { EvalProgress } from "#evals/progress";
import { FileSystem, Path } from "@effect/platform";
import { Array, Clock, Duration, Effect, Order, pipe } from "effect";
import { productionHash } from "#evals/memory/production/chain";
import {
  ensureProductionIgnored,
  PRODUCTION_MANIFEST_FILE,
  PRODUCTION_WINDOWS_DIRECTORY,
  ProductionDirectoryError,
} from "#evals/memory/production/files";
import { exportCodingKind, exportUnchainedKind } from "#evals/memory/production/kinds";
import {
  PRODUCTION_DEVIATIONS,
  productionChainingSummary,
  productionKindReport,
  productionSizes,
} from "#evals/memory/production/manifest";
import {
  fetchProductionMetadata,
  PRODUCTION_EVENT,
  PRODUCTION_EVENT_FILTERS,
  PRODUCTION_POSTHOG_HOST,
  PRODUCTION_POSTHOG_PROJECT_ID,
  PRODUCTION_SPAN_NAME,
} from "#evals/memory/production/posthog";
import { interleaveByKind, kindQuotas } from "#evals/memory/production/sample";
import { PRODUCTION_CORPUS_VERSION } from "#evals/memory/production/schemas";
import { makeEvalProgress } from "#evals/progress";

const CHAINED_KIND: MemoryExtractionSourceKind = "coding_session";

const METADATA_CONCURRENCY = 2;

const ensureFreshCorpusDirectory = Effect.fn("evals.memory.production.ensureFresh")(function* (
  directory: string,
) {
  const fileSystem = yield* FileSystem.FileSystem;
  const path = yield* Path.Path;

  const absolute = yield* ensureProductionIgnored(directory);
  const occupied = yield* Effect.forEach(
    [PRODUCTION_MANIFEST_FILE, PRODUCTION_WINDOWS_DIRECTORY],
    (entry) => fileSystem.exists(path.join(absolute, entry)),
  );

  if (Array.some(occupied, (exists) => exists)) {
    return yield* new ProductionDirectoryError({
      path: absolute,
      message: "the directory already holds a corpus; export into a fresh directory",
    });
  }

  return absolute;
});

export interface ProductionExportOptions {
  readonly days: number;
  readonly maxWindows: number | null;
  readonly outDir: string;
  readonly owner: string | null;
  readonly perKind: number;
  readonly seed: string;
  readonly sliceHours: number;
  readonly workspaces: ReadonlyArray<string>;
}

const dailyRanges = (range: ProductionTimeRange) => {
  const dayMs = Duration.toMillis(Duration.days(1));

  return Array.makeBy(
    Math.ceil((range.endMs - range.startMs) / dayMs),
    (index): ProductionTimeRange => ({
      startMs: range.startMs + index * dayMs,
      endMs: Math.min(range.endMs, range.startMs + (index + 1) * dayMs),
    }),
  );
};

const writeWindows = Effect.fn("evals.memory.production.writeWindows")(function* (
  outDir: string,
  windows: ReadonlyArray<ProductionWindow>,
) {
  const fileSystem = yield* FileSystem.FileSystem;
  const path = yield* Path.Path;

  const directory = path.join(outDir, PRODUCTION_WINDOWS_DIRECTORY);

  yield* fileSystem.makeDirectory(directory, { recursive: true });

  const digests = yield* Effect.forEach(windows, (window) => {
    const contents = JSON.stringify(window);

    return fileSystem
      .writeFileString(path.join(directory, `${window.id}.json`), contents)
      .pipe(Effect.as(`${window.id}:${productionHash(contents)}`));
  });

  return productionHash(Array.join(Array.sort(digests, Order.string), "\n"));
});

interface ExportOneKindOptions {
  readonly metadata: ReadonlyArray<ProductionTraceMetadata>;
  readonly options: ProductionExportOptions;
  readonly progress: EvalProgress;
  readonly quota: number;
  readonly range: ProductionTimeRange;
  readonly sourceKind: MemoryExtractionSourceKind;
}

const exportOneKind = Effect.fn("evals.memory.production.exportKind")(function* ({
  metadata,
  options,
  progress,
  quota,
  range,
  sourceKind,
}: ExportOneKindOptions) {
  const usable = Array.filter(metadata, ({ isError }) => !isError);
  const shared = {
    metadata: usable,
    owner: options.owner,
    progress,
    quota,
    seed: options.seed,
    sourceKind,
    workspaces: options.workspaces,
  };

  if (sourceKind === CHAINED_KIND) {
    return yield* exportCodingKind({ ...shared, range, sliceHours: options.sliceHours });
  }

  return yield* exportUnchainedKind(shared);
});

export const exportProductionCorpus = Effect.fn("evals.memory.production.export")(function* (
  options: ProductionExportOptions,
) {
  const path = yield* Path.Path;
  const fileSystem = yield* FileSystem.FileSystem;

  const outDir = yield* ensureFreshCorpusDirectory(options.outDir);

  const nowMs = yield* Clock.currentTimeMillis;
  const range: ProductionTimeRange = {
    startMs: nowMs - Duration.toMillis(Duration.days(options.days)),
    endMs: nowMs,
  };
  const progress = yield* makeEvalProgress("production-export", 0);
  const pages = yield* Effect.forEach(dailyRanges(range), fetchProductionMetadata, {
    concurrency: METADATA_CONCURRENCY,
  });
  const metadata = Array.flatMap(pages, ({ traces }) => traces);
  const byKind = Array.groupBy(metadata, ({ sourceKind }) => sourceKind);
  const kinds = pipe(
    metadata,
    Array.map(({ sourceKind }) => sourceKind),
    Array.dedupe,
    Array.sort(Order.string),
  );

  yield* progress.note(`listed ${metadata.length} traces across ${kinds.length} source kinds`);

  const quotas = kindQuotas({ kinds, maxWindows: options.maxWindows, perKind: options.perKind });
  const exports = yield* Effect.forEach(kinds, (sourceKind) => {
    const quota = quotas.get(sourceKind) ?? 0;

    return exportOneKind({
      metadata: byKind[sourceKind] ?? [],
      options,
      progress,
      quota,
      range,
      sourceKind,
    }).pipe(Effect.map((exported) => ({ exported, quota })));
  });
  const windows = interleaveByKind<ProductionWindow>({
    items: Array.flatMap(exports, ({ exported }) => exported.selected),
    kind: ({ sourceKind }) => sourceKind,
  });
  const corpusHash = yield* writeWindows(outDir, windows);
  const createdAtMs = yield* Clock.currentTimeMillis;
  const manifest: ProductionManifest = {
    version: PRODUCTION_CORPUS_VERSION,
    createdAt: new Date(createdAtMs).toISOString(),
    source: {
      host: PRODUCTION_POSTHOG_HOST,
      projectId: PRODUCTION_POSTHOG_PROJECT_ID,
      event: PRODUCTION_EVENT,
      spanName: PRODUCTION_SPAN_NAME,
      filters: [...PRODUCTION_EVENT_FILTERS, "$ai_is_error is not true"],
    },
    parameters: {
      days: options.days,
      perKind: options.perKind,
      maxWindows: options.maxWindows,
      ownerFilter: options.owner !== null,
      seed: options.seed,
      sliceHours: options.sliceHours,
      since: new Date(range.startMs).toISOString(),
      until: new Date(range.endMs).toISOString(),
    },
    corpusHash,
    windowCount: windows.length,
    windows: Array.map(windows, ({ id, sourceKind, originalMemoryCount }) => ({
      id,
      sourceKind,
      originalMemoryCount,
    })),
    kinds: Array.map(exports, ({ exported, quota }) =>
      productionKindReport({
        exported,
        metadata: byKind[exported.sourceKind] ?? [],
        quota,
      }),
    ),
    chaining: productionChainingSummary({
      exports: Array.map(exports, ({ exported }) => exported),
      windows,
    }),
    sizes: productionSizes(windows),
    deviations: [...PRODUCTION_DEVIATIONS],
  };

  yield* fileSystem.writeFileString(
    path.join(outDir, PRODUCTION_MANIFEST_FILE),
    `${JSON.stringify(manifest, null, 2)}\n`,
  );

  return manifest;
});

export const productionExportSummary = (manifest: ProductionManifest) => ({
  mode: "production-export" as const,
  diagnostic: { modelCalls: 0 as const },
  corpusHash: manifest.corpusHash,
  windowCount: manifest.windowCount,
  parameters: manifest.parameters,
  kinds: Array.map(manifest.kinds, ({ undecoded, ...report }) => ({
    ...report,
    undecoded: undecoded.length,
  })),
  chaining: { ...manifest.chaining, ambiguousJoins: manifest.chaining.ambiguousJoins.length },
  sizes: manifest.sizes,
});
