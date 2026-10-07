import type { TranscriptPart } from "@reintersect/database/agentTranscript";
import type { StoredItemOutputSummary, StoredOutputStatus } from "./types";
import { isStoredToolOutput, restoredDetailPart } from "@reintersect/database/agentTranscript";
import { getAgentChainItemDetailQuery } from "@reintersect/zero";
import { useZeroQuery } from "@reintersect/zero-svelte";
import { Option, Predicate, pipe } from "effect";
import { retainedPart } from "./retainedParts.svelte";
import { useStoredItemOutput } from "./storedItemOutputs.svelte";

interface ItemDetailOptions {
  conversationId: string;
  itemId: string;
  enabled: boolean;
  livePart?: TranscriptPart;
}

const previewOf = (output: object) =>
  Predicate.hasProperty(output, "preview") && Predicate.isString(output.preview)
    ? output.preview
    : undefined;

const reducedPart = (part: TranscriptPart | undefined) =>
  pipe(
    Option.fromNullable(part),
    Option.flatMap((candidate) =>
      Option.map(
        Option.liftPredicate(
          Predicate.hasProperty(candidate, "output") ? candidate.output : undefined,
          isStoredToolOutput,
        ),
        (output) => ({ part: candidate, preview: previewOf(output) }),
      ),
    ),
  );

export const useItemDetail = (getOptions: () => ItemDetailOptions) => {
  const options = $derived(getOptions());
  const conversationId = $derived(options.conversationId);
  const itemId = $derived(options.itemId);
  const livePart = $derived(options.livePart);
  const querying = $derived(options.enabled && livePart === undefined);

  const detail = useZeroQuery(
    () => (querying ? getAgentChainItemDetailQuery({ conversationId, itemId }) : undefined),
    { ttl: "5m" },
  );

  const queried = $derived(detail.current?.part as TranscriptPart | undefined);
  const reduced = $derived(reducedPart(queried));
  const retained = $derived(retainedPart(itemId));
  const storedOutput = useStoredItemOutput(() => ({
    conversationId,
    itemId,
    enabled: querying && Option.isSome(reduced) && retained === undefined,
  }));

  const queriedPart = $derived(
    Option.match(reduced, {
      onNone: () => queried,
      onSome: (summary) =>
        Option.getOrUndefined(
          Option.map(
            Option.flatMap(storedOutput, ({ output }) => output),
            (output) => restoredDetailPart(summary.part, Option.some(output)),
          ),
        ),
    }),
  );
  const part = $derived(livePart ?? queriedPart ?? retained);
  const storedStatus = $derived(
    Option.getOrUndefined(
      Option.map(storedOutput, ({ failed }): StoredOutputStatus => (failed ? "error" : "loading")),
    ),
  );
  const stored = $derived(
    part === undefined && querying
      ? Option.getOrUndefined(
          Option.map(
            reduced,
            ({ part: summaryPart, preview }): StoredItemOutputSummary<TranscriptPart> => ({
              part: summaryPart,
              preview,
              status: storedStatus,
            }),
          ),
        )
      : undefined,
  );
  const status = $derived.by(() => {
    if (part !== undefined) return "ready";
    if (!querying) return "idle";
    if (detail.error !== undefined || stored?.status === "error") return "error";

    return detail.complete && stored?.status === undefined ? "ready" : "loading";
  });

  return {
    get part() {
      return part;
    },
    get status() {
      return status;
    },
    get stored() {
      return stored;
    },
    retry: () =>
      Option.match(
        Option.filter(storedOutput, ({ failed }) => failed),
        { onNone: () => detail.refetch(), onSome: ({ retry }) => retry() },
      ),
  };
};
