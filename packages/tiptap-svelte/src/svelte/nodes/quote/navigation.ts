import type { QuoteSource, TextAnchor } from "@reintersect/tiptap/isomorphic";
import { getContext, setContext } from "svelte";

export interface QuoteNavigation {
  flash: (source: QuoteSource, anchor: TextAnchor) => void;
}

const QUOTE_NAVIGATION_KEY: unique symbol = Symbol.for("@reintersect/tiptap/quote-navigation");

export const setQuoteNavigation = (navigation: QuoteNavigation) => {
  setContext(QUOTE_NAVIGATION_KEY, navigation);
};

export const getQuoteNavigation = () =>
  getContext<QuoteNavigation | undefined>(QUOTE_NAVIGATION_KEY);
