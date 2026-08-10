import type { StickOptions } from "@reintersect/zero-virtual/core";
import type { ZeroVirtualizerStore } from "./useZeroVirtualizer.svelte";
import { createStickToBottomCache, DEFAULT_STICK_SLACK } from "@reintersect/zero-virtual/core";

export class StickToBottom<TListContextParams, TRow, TStartRow> {
  constructor(
    virtualizer: () => ZeroVirtualizerStore<TListContextParams, TRow, TStartRow> | undefined,
    options: () => StickOptions = () => ({}),
  ) {
    const cache = createStickToBottomCache();
    const enabled = $derived(options().enabled ?? true);
    const slack = $derived(options().slack ?? DEFAULT_STICK_SLACK);

    $effect(() => {
      const store = virtualizer();
      if (!enabled || store === undefined) {
        cache.detach();
        return;
      }

      void store.items;
      cache.ensure(store, slack);
    });

    $effect(() => () => cache.detach());
  }
}

export const useStickToBottom = <TListContextParams, TRow, TStartRow>(
  virtualizer: () => ZeroVirtualizerStore<TListContextParams, TRow, TStartRow> | undefined,
  options?: () => StickOptions,
) => new StickToBottom(virtualizer, options);
