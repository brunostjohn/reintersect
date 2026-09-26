import type { QuoteSource, QuoteSourceKind, TextAnchor } from "@reintersect/tiptap/isomorphic";
import type { useTextReactionAnchors } from "./useTextReactionAnchors.svelte.ts";
import { setQuoteNavigation } from "@reintersect/tiptap-svelte";
import { getContext, setContext, untrack } from "svelte";

const QUOTE_FLASH_CTX_KEY = "quoteFlashState";

export const QUOTE_FLASH_HIGHLIGHT_KEY = "flash";

export const QUOTE_FLASH_HIGHLIGHT_MS = 2500;

export const QUOTE_FLASH_PENDING_MS = 10_000;

interface PendingQuoteFlash {
  source: QuoteSource;
  anchor: TextAnchor;
}

type QuoteFlashAnchors = Pick<
  ReturnType<typeof useTextReactionAnchors>,
  "container" | "addTransientEntry" | "flash"
>;

export class QuoteFlashState {
  #pending = $state.raw<PendingQuoteFlash | null>(null);
  #expiry: ReturnType<typeof setTimeout> | undefined;

  get pending() {
    return this.#pending;
  }

  request = (source: QuoteSource, anchor: TextAnchor) => {
    clearTimeout(this.#expiry);
    this.#pending = { source, anchor };
    this.#expiry = setTimeout(this.#expire, QUOTE_FLASH_PENDING_MS);
  };

  take = (kind: QuoteSourceKind, id: string) => {
    const pending = this.#pending;
    if (pending === null || pending.source.kind !== kind || pending.source.id !== id) return null;

    this.#expire();
    return pending.anchor;
  };

  #expire = () => {
    clearTimeout(this.#expiry);
    this.#expiry = undefined;
    this.#pending = null;
  };
}

export const provideQuoteFlash = () => {
  const state = setContext(QUOTE_FLASH_CTX_KEY, new QuoteFlashState());

  setQuoteNavigation({ flash: state.request });
  return state;
};

export const useQuoteFlash = () => getContext<QuoteFlashState | undefined>(QUOTE_FLASH_CTX_KEY);

interface QuoteFlashLanding {
  anchors: QuoteFlashAnchors;
  source: QuoteSource;
}

export const useQuoteFlashLanding = (get: () => QuoteFlashLanding) => {
  const quoteFlash = useQuoteFlash();
  const landing: { remove?: () => void } = {};

  $effect(() => {
    const { anchors, source } = get();
    if (quoteFlash === undefined || anchors.container === null) return;

    const anchor = quoteFlash.take(source.kind, source.id);
    if (anchor === null) return;

    untrack(() => {
      landing.remove?.();
      landing.remove = anchors.addTransientEntry(
        QUOTE_FLASH_HIGHLIGHT_KEY,
        anchor,
        QUOTE_FLASH_HIGHLIGHT_MS,
      );
      anchors.flash(QUOTE_FLASH_HIGHLIGHT_KEY);
    });
  });
};
