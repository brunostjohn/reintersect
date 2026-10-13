import type { ProductionWindow } from "#evals/memory/production/schemas";
import type {
  ProductionChain,
  ProductionChainEntry,
  ProductionLinkConfidence,
  ProductionMergeGroup,
  ProductionTrace,
} from "#evals/memory/production/types";
import { Array, Option, Order, pipe } from "effect";
import { productionHash } from "#evals/memory/production/chain";
import { mergeProductionModelInputs, newMessageChars } from "#evals/memory/production/merge";
import { PRODUCTION_PAYLOAD_FRAMING } from "#evals/memory/production/payload";
import { sumOf } from "#evals/memory/runs/latency";

const WINDOW_ID_HASH_CHARS = 16;

const SESSION_KEY_HASH_CHARS = 16;

const LINK_STRENGTH: Record<ProductionLinkConfidence, number> = {
  ambiguous: 0,
  weak: 1,
  exact: 2,
};

export const productionWindowId = (traces: ReadonlyArray<ProductionTrace>) => {
  const [first] = traces;
  const kind = first === undefined ? "unknown" : first.sourceKind.replaceAll("_", "-");
  const digest = productionHash(
    Array.join(
      Array.map(traces, ({ traceId }) => traceId),
      ",",
    ),
  );

  return `${kind}-${digest.slice(0, WINDOW_ID_HASH_CHARS)}`;
};

const weakestLink = (entries: ReadonlyArray<ProductionChainEntry>) =>
  pipe(
    Array.filterMap(entries, ({ link }) => Option.fromNullable(link)),
    Array.sort(
      Order.mapInput(Order.number, (link: ProductionLinkConfidence) => LINK_STRENGTH[link]),
    ),
    Array.head,
    Option.getOrElse((): ProductionWindow["chainConfidence"] => "single"),
  );

const distinctSorted = (values: ReadonlyArray<string>) =>
  pipe(Array.dedupe(values), Array.sort(Order.string));

interface WindowFieldsOptions {
  readonly traces: readonly [ProductionTrace, ...ProductionTrace[]];
  readonly modelInput: ProductionWindow["modelInput"];
}

const windowFields = ({ traces, modelInput }: WindowFieldsOptions) => {
  const first = Array.headNonEmpty(traces);
  const last = Array.lastNonEmpty(traces);

  return {
    id: productionWindowId(traces),
    sourceKind: first.sourceKind,
    modelInput,
    constituentTraceIds: Array.map(traces, ({ traceId }) => traceId),
    startedAt: new Date(first.atMs).toISOString(),
    endedAt: new Date(last.atMs).toISOString(),
    originalModels: distinctSorted(Array.map(traces, ({ model }) => model)),
    originalPromptVersions: distinctSorted(
      Array.filterMap(traces, ({ promptVersion }) => Option.fromNullable(promptVersion)),
    ),
    originalMemoryCount: sumOf(traces, ({ memoryCount }) => memoryCount),
    originalCostUsd: sumOf(traces, ({ costUsd }) => costUsd),
    originalInputTokens: sumOf(traces, ({ inputTokens }) => inputTokens),
    originalOutputTokens: sumOf(traces, ({ outputTokens }) => outputTokens),
    newMessageCount: modelInput.newMessages.length,
    newMessageChars: newMessageChars(modelInput),
    existingMemoryCount: modelInput.existingMemories.length,
    estimatedPromptChars:
      last.staticPromptChars +
      PRODUCTION_PAYLOAD_FRAMING.length +
      JSON.stringify(modelInput).length,
  };
};

export const unchainedProductionWindow = (trace: ProductionTrace): ProductionWindow => ({
  ...windowFields({ traces: [trace], modelInput: trace.modelInput }),
  sessionKey: null,
  chainConfidence: "single",
  chainStart: "unchained",
  splitReason: "unchained",
});

export interface MergedProductionWindowOptions {
  readonly chain: ProductionChain;
  readonly group: ProductionMergeGroup;
}

export const mergedProductionWindow = ({
  chain,
  group,
}: MergedProductionWindowOptions): ProductionWindow => {
  const traces = Array.map(group.entries, ({ trace }) => trace);
  const head = Array.headNonEmpty(chain.entries).trace;
  const internalLinks = Array.drop(group.entries, 1);

  return {
    ...windowFields({
      traces,
      modelInput: mergeProductionModelInputs(Array.map(traces, ({ modelInput }) => modelInput)),
    }),
    sessionKey: productionHash(`${chain.bucket}:${head.traceId}`).slice(0, SESSION_KEY_HASH_CHARS),
    chainConfidence: weakestLink(internalLinks),
    chainStart: group.includesHead ? chain.start : "continued",
    splitReason: group.splitReason,
  };
};
