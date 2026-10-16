import type { HarnessStep } from "$lib/components/agents/harness/types";
import type { IndexedViewChainPart } from "$lib/components/agents/parts/types";
import { Array, Option, pipe } from "effect";
import { getMultiExecuteToolSlugs } from "$lib/components/agents/parts/activity";

export const getChainToolSlugs = (parts: IndexedViewChainPart[]) =>
  pipe(
    parts,
    Array.flatMap(({ part }) =>
      part.type === "tool-ExecuteConnectorTools" ? getMultiExecuteToolSlugs(part) : [],
    ),
  );

export const getChainConnectedSlugs = (parts: IndexedViewChainPart[]) =>
  pipe(
    parts,
    Array.filterMap(({ part }) =>
      part.type === "tool-createConnection" &&
      part.state === "output-available" &&
      part.output?.outcome === "connected" &&
      "toolkitSlug" in part.output
        ? Option.fromNullable(part.output.toolkitSlug)
        : Option.none(),
    ),
    Array.dedupe,
  );

export const getChainHarnessStepCount = (
  parts: ReadonlyArray<IndexedViewChainPart>,
  kind: HarnessStep["kind"],
) =>
  Array.filter(parts, ({ part }) => part.type === "harness-step" && part.step.kind === kind).length;

export const getChainQuestionCount = (parts: IndexedViewChainPart[]) =>
  pipe(
    parts,
    Array.flatMap(({ part }) =>
      part.type === "tool-multiChoice" && part.state === "output-available"
        ? [part.output?.answers?.length ?? 0]
        : [],
    ),
    Array.reduce(0, (total, count) => total + count),
  );
