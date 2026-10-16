import type { ItemDetailScope, StoredItemOutput, StoredItemOutputSummary } from "./types";
import { transcriptItemId } from "@reintersect/database/agentTranscript";
import { Option } from "effect";
import { getContext, setContext } from "svelte";
import { useStoredItemOutput } from "./storedItemOutputs.svelte";
import { useItemDetail } from "./useItemDetail.svelte";
import { useItemDetailPrefetch } from "./useItemDetailPrefetch.svelte";

const ITEM_DETAIL_SCOPE_KEY = Symbol("agent-item-detail-scope");

const DETACHED_ITEM_DETAIL = {
  part: undefined,
  status: "idle",
  stored: undefined,
  retry: () => undefined,
} as const;

type ItemDetailScopeLookup = () => ItemDetailScope;

export const provideItemDetailScope = (scope: ItemDetailScopeLookup) =>
  setContext(ITEM_DETAIL_SCOPE_KEY, scope);

interface ChainItemDetailOptions {
  partIndex: number;
  enabled: boolean;
}

export const useChainItemDetail = (getOptions: () => ChainItemDetailOptions) => {
  const scope = getContext<ItemDetailScopeLookup | undefined>(ITEM_DETAIL_SCOPE_KEY);

  if (scope === undefined) return DETACHED_ITEM_DETAIL;

  const detail = useItemDetail(() => {
    const { conversationId, messageId, livePart } = scope();
    const { partIndex, enabled } = getOptions();

    return {
      conversationId,
      itemId: transcriptItemId(messageId, partIndex),
      enabled,
      livePart: livePart(partIndex),
    };
  });
  const project = $derived(scope().project);
  const part = $derived(
    project === undefined || detail.part === undefined ? detail.part : project(detail.part),
  );
  const stored = $derived<StoredItemOutputSummary | undefined>(
    project === undefined || detail.stored === undefined
      ? detail.stored
      : { ...detail.stored, part: project(detail.stored.part) },
  );

  return {
    get part() {
      return part;
    },
    get status() {
      return detail.status;
    },
    get stored() {
      return stored;
    },
    retry: detail.retry,
  };
};

interface ChainItemDetailPrefetchOptions {
  partIndex: number;
  active: boolean;
}

export const useChainItemDetailPrefetch = (getOptions: () => ChainItemDetailPrefetchOptions) => {
  const scope = getContext<ItemDetailScopeLookup | undefined>(ITEM_DETAIL_SCOPE_KEY);

  if (scope === undefined) return;

  useItemDetailPrefetch(() => {
    const { conversationId, messageId, livePart } = scope();
    const { partIndex, active } = getOptions();

    return {
      conversationId,
      itemId: transcriptItemId(messageId, partIndex),
      active: active && livePart(partIndex) === undefined,
    };
  });
};

interface ChainItemStoredOutputOptions {
  partIndex: number;
  enabled: boolean;
}

export const useChainItemStoredOutput = (getOptions: () => ChainItemStoredOutputOptions) => {
  const scope = getContext<ItemDetailScopeLookup | undefined>(ITEM_DETAIL_SCOPE_KEY);

  if (scope === undefined) return Option.none<StoredItemOutput>();

  return useStoredItemOutput(() => {
    const { conversationId, messageId } = scope();
    const { partIndex, enabled } = getOptions();

    return { conversationId, itemId: transcriptItemId(messageId, partIndex), enabled };
  });
};
