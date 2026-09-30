import type { QuoteConversationSource, QuoteSource } from "@reintersect/tiptap/isomorphic";

interface QuotePreload {
  complete: Promise<void>;
  cleanup: () => void;
}

export const preloadQuoteSources = (
  sources: readonly QuoteSource[],
  preload: (source: QuoteConversationSource) => QuotePreload,
) => {
  const preloads = sources
    .filter(
      (source): source is QuoteConversationSource =>
        source.kind === "post" || source.kind === "reply",
    )
    .map(preload);
  if (preloads.length === 0) return;

  const active = new Set(preloads);
  const release = (item: QuotePreload) => {
    if (!active.delete(item)) return;
    item.cleanup();
    if (active.size === 0) clearTimeout(timeout);
  };
  const timeout = setTimeout(() => {
    for (const item of active) release(item);
  }, 10_000);

  for (const item of preloads) {
    void item.complete.then(
      () => release(item),
      () => release(item),
    );
  }

  return () => {
    clearTimeout(timeout);
    for (const item of active) release(item);
  };
};
