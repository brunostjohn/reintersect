import type { AgentUIMessage } from "@reintersect/background-jobs/ai";
import type { WebSearchSource } from "$lib/components/agents/parts/webSearchSources";
import { Array, pipe } from "effect";
import { getWebSearchCitations } from "$lib/components/agents/parts/webSearchSources";

export const getMessageCitations = (
  parts: AgentUIMessage["parts"],
): ReadonlyMap<string, WebSearchSource> =>
  new Map(
    pipe(
      parts,
      Array.filter((part) => part.type === "tool-COMPOSIO_MULTI_EXECUTE_TOOL"),
      Array.flatMap(getWebSearchCitations),
      Array.map((source) => [source.url, source] as const),
    ),
  );
