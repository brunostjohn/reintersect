import type { WebSearchSource } from "$lib/components/agents/parts/webSearchSources";
import { getContext, setContext } from "svelte";

const CITATION_CONTEXT_KEY = Symbol("agent-mdx-citations");

export type CitationLookup = () => ReadonlyMap<string, WebSearchSource>;

export const setCitationContext = (citations: CitationLookup) =>
  setContext(CITATION_CONTEXT_KEY, citations);

export const getCitationContext = () =>
  getContext<CitationLookup | undefined>(CITATION_CONTEXT_KEY);
