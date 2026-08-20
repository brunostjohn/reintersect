import type { IndexedChainPart } from "$lib/components/agents/parts/types";
import { Array, pipe } from "effect";
import { getMultiExecuteToolSlugs } from "$lib/components/agents/parts/activity";

export const getChainToolSlugs = (parts: IndexedChainPart[]) =>
  pipe(
    parts,
    Array.flatMap(({ part }) =>
      part.type === "tool-COMPOSIO_MULTI_EXECUTE_TOOL" ? getMultiExecuteToolSlugs(part) : [],
    ),
  );

export const getChainConnectedSlugs = (parts: IndexedChainPart[]) =>
  pipe(
    parts,
    Array.flatMap(({ part }) =>
      part.type === "tool-createConnection" &&
      part.state === "output-available" &&
      part.output.outcome === "connected"
        ? [part.output.toolkitSlug]
        : [],
    ),
    Array.dedupe,
  );

export const getChainQuestionCount = (parts: IndexedChainPart[]) =>
  pipe(
    parts,
    Array.flatMap(({ part }) =>
      part.type === "tool-multiChoice" && part.state === "output-available"
        ? [part.output.answers.length]
        : [],
    ),
    Array.reduce(0, (total, count) => total + count),
  );
