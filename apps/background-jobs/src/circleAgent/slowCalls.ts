import type { ExecuteConnectorToolsInput } from "#ai/connectedTools/toolsSchemas";
import type { ClassifiedConnectionItem, SlowConnectionItem } from "./ledgerTypes";
import { Array, String } from "effect";
import { toolkitDisplayName } from "./copy";

const SLOW_CALL_INPUT_MAX_CHARS = 4000;

const CONTINUED_CALLS_LEAD =
  "A connected app didn't answer in time, so this run picks up its calls.";

type ExecuteItemInput = ExecuteConnectorToolsInput["tools"][number];

const itemInput = ({ tool_slug, arguments: toolArguments, auth }: ExecuteItemInput) => {
  const input = JSON.stringify({ tool_slug, arguments: toolArguments, auth });

  return String.length(input) > SLOW_CALL_INPUT_MAX_CHARS
    ? `${String.takeLeft(input, SLOW_CALL_INPUT_MAX_CHARS)}…`
    : input;
};

const itemLine = ({ effect, toolkit, input }: SlowConnectionItem) =>
  effect === "write"
    ? `This change was sent and may already have gone through. Check ${toolkitDisplayName(toolkit)} for it first and run it only if it isn't there: ${input}`
    : `Run this read again: ${input}`;

export const slowConnectionItems = (
  tools: ReadonlyArray<ExecuteItemInput>,
  items: ReadonlyArray<ClassifiedConnectionItem>,
) =>
  Array.zipWith(items, tools, ({ toolSlug, toolkit, effect }, tool) => ({
    toolSlug,
    toolkit,
    effect,
    input: itemInput(tool),
  }));

export const continuedBrief = (brief: string, items: ReadonlyArray<SlowConnectionItem>) =>
  Array.match(items, {
    onEmpty: () => brief,
    onNonEmpty: (continued) =>
      Array.join([brief, CONTINUED_CALLS_LEAD, ...Array.map(continued, itemLine)], "\n"),
  });
