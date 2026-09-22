import type { VariantGroup } from "./types";
import { createConnectionPart, multiChoicePart } from "./clientToolParts";
import { multiExecutePart, searchToolsPart, workbenchPart } from "./connectorParts";
import { assistantMessage, messageTiming, stepStart, textPart } from "./messages";
import { type ReasoningShape, reasoningPart } from "./reasoning";
import { TOOL_PART_STATES, variantId } from "./types";

export const FIXTURE_BASE_MS = Date.UTC(2026, 0, 1);

const STEP_MS = 4200;

const timedChain = <Part>(id: string, ordinal: number, parts: Part[]) =>
  assistantMessage({
    id,
    parts: [stepStart(), ...parts],
    timing: messageTiming({
      startedAt: FIXTURE_BASE_MS + ordinal * 60_000,
      steps: 1,
      stepMs: STEP_MS,
    }),
  });

interface ToolVariantOptions<Part> {
  group: VariantGroup;
  ordinal: number;
  name: string;
  part: Part;
  trailingText: string;
}

const toolVariant = <Part>({
  group,
  ordinal,
  name,
  part,
  trailingText,
}: ToolVariantOptions<Part>) => {
  const id = variantId(group, ordinal);

  return {
    id,
    group,
    name,
    role: "assistant" as const,
    message: timedChain(id, ordinal, [part, textPart(trailingText)]),
  };
};

const REASONING_SHAPES: { shape: ReasoningShape; state: "streaming" | "done" }[] = [
  { shape: "plainNoDetail", state: "done" },
  { shape: "provisionalHeading", state: "done" },
  { shape: "closedHeadingOnly", state: "done" },
  { shape: "descriptiveWithDetail", state: "done" },
  { shape: "plainWithDetail", state: "done" },
  { shape: "descriptiveWithDetail", state: "streaming" },
  { shape: "empty", state: "streaming" },
  { shape: "empty", state: "done" },
];

export const REASONING_VARIANTS = REASONING_SHAPES.map(({ shape, state }, index) =>
  toolVariant({
    group: "reasoning",
    ordinal: index + 1,
    name: `reasoning.${shape}.${state}`,
    part: reasoningPart({ shape, state }),
    trailingText: `Reasoning shape \`${shape}\` in state \`${state}\`.`,
  }),
);

export const SEARCH_TOOLS_VARIANTS = [
  ...TOOL_PART_STATES.map((state, index) =>
    toolVariant({
      group: "searchTools",
      ordinal: index + 1,
      name: `searchTools.single.${state}`,
      part: searchToolsPart({ state, subject: "single", ordinal: index + 1 }),
      trailingText: `Tool search in state \`${state}\`.`,
    }),
  ),
  ...(["none", "many", "unnamed"] as const).map((subject, index) =>
    toolVariant({
      group: "searchTools",
      ordinal: index + 11,
      name: `searchTools.${subject}.output-available`,
      part: searchToolsPart({ state: "output-available", subject, ordinal: index + 11 }),
      trailingText: `Tool search with the \`${subject}\` query shape.`,
    }),
  ),
];

export const WORKBENCH_VARIANTS = [
  ...TOOL_PART_STATES.map((state, index) =>
    toolVariant({
      group: "workbench",
      ordinal: index + 1,
      name: `workbench.plain.${state}`,
      part: workbenchPart({ state, thought: "plain", ordinal: index + 1 }),
      trailingText: `Workbench in state \`${state}\`.`,
    }),
  ),
  ...(["absent", "punctuated"] as const).map((thought, index) =>
    toolVariant({
      group: "workbench",
      ordinal: index + 11,
      name: `workbench.${thought}.output-available`,
      part: workbenchPart({ state: "output-available", thought, ordinal: index + 11 }),
      trailingText: `Workbench with a \`${thought}\` thought.`,
    }),
  ),
];

export const MULTI_EXECUTE_VARIANTS = [
  ...TOOL_PART_STATES.map((state, index) =>
    toolVariant({
      group: "multiExecute",
      ordinal: index + 1,
      name: `multiExecute.repeated.${state}`,
      part: multiExecutePart({ state, spread: "repeated", ordinal: index + 1 }),
      trailingText: `Multi-execute in state \`${state}\`.`,
    }),
  ),
  ...(["single", "spread"] as const).map((spread, index) =>
    toolVariant({
      group: "multiExecute",
      ordinal: index + 11,
      name: `multiExecute.${spread}.output-available`,
      part: multiExecutePart({ state: "output-available", spread, ordinal: index + 11 }),
      trailingText: `Multi-execute across the \`${spread}\` slug set.`,
    }),
  ),
];

const ANSWER_MIXES = [
  { name: "single", questionCount: 1, answers: ["reply" as const] },
  {
    name: "mixed",
    questionCount: 4,
    answers: ["reply" as const, "userTyped" as const, "skipped" as const, "reply" as const],
  },
  {
    name: "allSkipped",
    questionCount: 2,
    answers: ["skipped" as const, "skipped" as const],
  },
];

export const MULTI_CHOICE_VARIANTS = [
  ...TOOL_PART_STATES.map((state, index) =>
    toolVariant({
      group: "multiChoice",
      ordinal: index + 1,
      name: `multiChoice.pair.${state}`,
      part: multiChoicePart({
        state,
        questionCount: 2,
        answers: ["reply", "userTyped"],
        ordinal: index + 1,
      }),
      trailingText: `Questions in state \`${state}\`.`,
    }),
  ),
  ...ANSWER_MIXES.map(({ name, questionCount, answers }, index) =>
    toolVariant({
      group: "multiChoice",
      ordinal: index + 11,
      name: `multiChoice.${name}.output-available`,
      part: multiChoicePart({
        state: "output-available",
        questionCount,
        answers,
        ordinal: index + 11,
      }),
      trailingText: `Questions answered with the \`${name}\` mix.`,
    }),
  ),
];

export const CREATE_CONNECTION_VARIANTS = [
  ...TOOL_PART_STATES.map((state, index) =>
    toolVariant({
      group: "createConnection",
      ordinal: index + 1,
      name: `createConnection.linear.${state}`,
      part: createConnectionPart({
        state,
        toolkitSlug: "linear",
        outcome: "connected",
        ordinal: index + 1,
      }),
      trailingText: `Connection request in state \`${state}\`.`,
    }),
  ),
  ...(["alreadyConnected", "cancelled", "failed"] as const).map((outcome, index) =>
    toolVariant({
      group: "createConnection",
      ordinal: index + 11,
      name: `createConnection.gmail.${outcome}`,
      part: createConnectionPart({
        state: "output-available",
        toolkitSlug: "gmail",
        outcome,
        ordinal: index + 11,
      }),
      trailingText: `Connection resolved as \`${outcome}\`.`,
    }),
  ),
];
