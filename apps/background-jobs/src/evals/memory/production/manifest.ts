import type { ProductionKindExport } from "#evals/memory/production/kinds";
import type {
  ProductionDistribution,
  ProductionKindReport,
  ProductionManifest,
  ProductionWindow,
} from "#evals/memory/production/schemas";
import type { ProductionTraceMetadata } from "#evals/memory/production/types";
import { Array, Option, Order, Record } from "effect";
import { distinctOwners } from "#evals/memory/production/decodeTraces";
import { mean, percentile } from "#evals/memory/runs/latency";

const P50 = 0.5;

const P90 = 0.9;

export const PRODUCTION_DEVIATIONS = [
  "coding_session windows are merged from consecutive production extractions at the new cadence (split on a 10 minute idle gap, a span over 60 minutes, 200 events or 60,000 new-message characters). Time comes from each trace's timestamp, which is the extraction time about 30 seconds after the last upload, because message observedOn carries only a date; the 60 minute span is measured from the first constituent's extraction, not from its first event.",
  "A merged window that would pass a production cap is split rather than truncated, which matches production re-scheduling the remainder immediately.",
  "Session end and compaction are not observable in the traces; the end of a chain stands in for them.",
  "Chains never cross a sampling slice: a session that spans a slice boundary restarts as an orphan in the next slice, and its last window in the slice closes early.",
  "existingMemories of a merged window is the deduplicated union of its constituents' retrieved memories, renumbered e1..eN; production would retrieve by similarity against the merged content.",
  "priorMessages come from the first constituent; currentDate, workspace, people, peopleProfiles, members, circles and repositories come from the latest constituent; consecutive extractions whose rosters differ are split (splitReason roster). newMessages are renumbered s1..sN.",
  "Every other source kind keeps its original production window unchanged, because its scheduling is unchanged.",
  "A coding_session extraction whose priorMessages equal a later one's and whose newMessages are a prefix of (or equal to) the later one's within 60 minutes is a re-extraction of the same window; it is dropped before chaining and counted in chaining.reextractionsDropped.",
  "Payloads written before the members directory existed decode with members: [].",
  "Errored generations ($ai_is_error) are excluded; repair-stage and subscription-billed generations are out of scope (memory_call = 'initial', billing = 'provider').",
  "Samples are stratified: label-positive (the historical output held at least one memory) and empty windows alternate where both exist. kinds[].poolNonEmpty over kinds[].poolWindows is the natural share for reweighting.",
  "Payloads decode against the current MemoryExtractionSource schema with excess properties rejected; a payload that no longer decodes is dropped and listed in kinds[].undecoded with the issue path only.",
  "originalCostUsd and the original token counts of a merged window are sums over its constituents, each of which paid for the static instructions separately; production-extract re-runs every window on the current prompt.",
] as const;

export const productionDistribution = (values: ReadonlyArray<number>): ProductionDistribution => {
  const sorted = Array.sort(values, Order.number);

  return {
    count: values.length,
    min: Option.getOrNull(Array.head(sorted)),
    p50: percentile(values, P50),
    p90: percentile(values, P90),
    max: Option.getOrNull(Array.last(sorted)),
    mean: mean(values),
  };
};

export interface ProductionKindReportOptions {
  readonly exported: ProductionKindExport;
  readonly metadata: ReadonlyArray<ProductionTraceMetadata>;
  readonly quota: number;
}

export const productionKindReport = ({
  exported,
  metadata,
  quota,
}: ProductionKindReportOptions): ProductionKindReport => {
  const listed = Array.filter(metadata, ({ isError }) => !isError);
  const nonEmpty = Array.filter(
    exported.selected,
    ({ originalMemoryCount }) => originalMemoryCount > 0,
  );
  const fetched = exported.decoded.traces.length;
  const windowsPerTrace =
    exported.slicesFetched === 0 || fetched === 0 ? 1 : exported.poolMemoryCounts.length / fetched;

  return {
    sourceKind: exported.sourceKind,
    tracesListed: listed.length,
    errorsExcluded: metadata.length - listed.length,
    quota,
    slicesFetched: exported.slicesFetched,
    tracesFetched:
      fetched +
      exported.decoded.missingContent +
      exported.decoded.undecoded.length +
      exported.decoded.workspaceExcluded +
      exported.decoded.ownerExcluded,
    missingContent: exported.decoded.missingContent,
    undecoded: exported.decoded.undecoded,
    ownerExcluded: exported.decoded.ownerExcluded,
    poolWindows: exported.poolMemoryCounts.length,
    poolNonEmpty: Array.filter(exported.poolMemoryCounts, (count) => count > 0).length,
    poolConstituents: productionDistribution(
      Array.map(exported.poolWindows, ({ constituentTraceIds }) => constituentTraceIds.length),
    ),
    poolNewMessageChars: productionDistribution(
      Array.map(exported.poolWindows, ({ newMessageChars }) => newMessageChars),
    ),
    windows: exported.selected.length,
    nonEmptyWindows: nonEmpty.length,
    emptyWindows: exported.selected.length - nonEmpty.length,
    distinctOwners: distinctOwners(exported.decoded.traces),
    estimatedCallsInPeriod: Math.round(listed.length * windowsPerTrace),
  };
};

const countBy = <A extends string>(values: ReadonlyArray<A>) =>
  Array.reduce(values, Record.empty<string, number>(), (counts, value) =>
    Record.set(counts, value, (counts[value] ?? 0) + 1),
  );

export interface ProductionChainingSummaryOptions {
  readonly exports: ReadonlyArray<ProductionKindExport>;
  readonly windows: ReadonlyArray<ProductionWindow>;
}

export const productionChainingSummary = ({
  exports,
  windows,
}: ProductionChainingSummaryOptions): ProductionManifest["chaining"] => {
  const chains = Array.flatMap(exports, (exported) => exported.chains);
  const links = Array.filterMap(
    Array.flatMap(chains, ({ entries }) => entries),
    ({ link }) => Option.fromNullable(link),
  );

  return {
    sessionStarts: Array.filter(chains, ({ start }) => start === "session_start").length,
    orphans: Array.filter(chains, ({ start }) => start === "orphan").length,
    links: {
      exact: Array.filter(links, (link) => link === "exact").length,
      weak: Array.filter(links, (link) => link === "weak").length,
      ambiguous: Array.filter(links, (link) => link === "ambiguous").length,
    },
    ambiguousJoins: Array.flatMap(exports, ({ ambiguousJoins }) => ambiguousJoins),
    reextractionsDropped: Array.flatMap(exports, ({ reextractionsDropped }) => reextractionsDropped)
      .length,
    splitReasons: countBy(Array.flatMap(exports, ({ poolSplitReasons }) => poolSplitReasons)),
    multiPromptVersionWindows: Array.filter(
      windows,
      ({ originalPromptVersions }) => originalPromptVersions.length > 1,
    ).length,
  };
};

export const productionSizes = (windows: ReadonlyArray<ProductionWindow>) => ({
  newMessageChars: productionDistribution(Array.map(windows, (window) => window.newMessageChars)),
  newMessageCount: productionDistribution(Array.map(windows, (window) => window.newMessageCount)),
  constituents: productionDistribution(
    Array.map(windows, (window) => window.constituentTraceIds.length),
  ),
  existingMemories: productionDistribution(
    Array.map(windows, (window) => window.existingMemoryCount),
  ),
});
