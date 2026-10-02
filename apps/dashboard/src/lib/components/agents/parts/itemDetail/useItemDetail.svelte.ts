import type { TranscriptPart } from "@reintersect/database/agentTranscript";
import { getAgentChainItemDetailQuery } from "@reintersect/zero";
import { useZeroQuery } from "@reintersect/zero-svelte";
import { retainedPart } from "./retainedParts.svelte";

interface ItemDetailOptions {
  conversationId: string;
  itemId: string;
  enabled: boolean;
  livePart?: TranscriptPart;
}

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

  const part = $derived(
    livePart ?? (detail.current?.part as TranscriptPart | undefined) ?? retainedPart(itemId),
  );
  const status = $derived.by(() => {
    if (part !== undefined) return "ready";
    if (!querying) return "idle";
    if (detail.error !== undefined) return "error";

    return detail.complete ? "ready" : "loading";
  });

  return {
    get part() {
      return part;
    },
    get status() {
      return status;
    },
    retry: () => detail.refetch(),
  };
};
