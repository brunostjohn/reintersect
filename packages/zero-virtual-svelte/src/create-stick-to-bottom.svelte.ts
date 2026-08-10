import type { ZeroVirtualizerStore } from "./create-zero-virtualizer.svelte";
import {
  createStickToBottomCache,
  DEFAULT_STICK_SLACK,
  type StickOptions,
} from "@rocicorp/zero-virtual/core";

export function createStickToBottom<TRow>(
  virtualizer: ZeroVirtualizerStore<TRow>,
  options: () => StickOptions = () => ({}),
): void {
  const cache = createStickToBottomCache();
  $effect(() => () => cache.detach());

  $effect(() => {
    const snapshot = virtualizer.current;
    const { enabled = true, slack = DEFAULT_STICK_SLACK } = options();
    if (!enabled) {
      cache.detach();
      return;
    }
    cache.ensure(snapshot, slack);
  });
}
