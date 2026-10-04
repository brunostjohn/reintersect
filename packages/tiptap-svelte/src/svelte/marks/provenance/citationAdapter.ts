import type { CitationDataAdapter } from "./types";
import { getContext, setContext } from "svelte";

const CITATION_DATA_ADAPTER_KEY: unique symbol = Symbol.for(
  "@reintersect/tiptap/citation-data-adapter",
);

export const setCitationDataAdapter = (adapter: CitationDataAdapter) =>
  setContext(CITATION_DATA_ADAPTER_KEY, adapter);

export const useCitationDataAdapter = () =>
  getContext<CitationDataAdapter | undefined>(CITATION_DATA_ADAPTER_KEY);
