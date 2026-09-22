import {
  inertManageConnectionsPart,
  inertToolSchemasPart,
  searchToolsPart,
} from "./connectorParts";
import {
  assistantMessage,
  messageTiming,
  stepStart,
  textPart,
  untimedAssistantMessage,
} from "./messages";
import { reasoningPart } from "./reasoning";
import { variantId } from "./types";
import { FIXTURE_BASE_MS } from "./variantsTools";

const STEP_MS = 3100;

const chainPart = (ordinal: number) =>
  searchToolsPart({ state: "output-available", subject: "single", ordinal: ordinal + 40 });

const timing = (steps: number) =>
  messageTiming({ startedAt: FIXTURE_BASE_MS, steps, stepMs: STEP_MS });

const segment = <Message>(ordinal: number, name: string, build: (id: string) => Message) => {
  const id = variantId("segments", ordinal);

  return { id, group: "segments" as const, name, role: "assistant" as const, message: build(id) };
};

export const SEGMENT_VARIANTS = [
  segment(1, "segments.noStepStart", (id) =>
    assistantMessage({
      id,
      parts: [reasoningPart({ shape: "plainWithDetail", state: "done" }), textPart("No step.")],
      timing: timing(0),
    }),
  ),
  segment(2, "segments.oneStep", (id) =>
    assistantMessage({
      id,
      parts: [stepStart(), chainPart(2), textPart("One step, one chain.")],
      timing: timing(1),
    }),
  ),
  segment(3, "segments.twoSteps", (id) =>
    assistantMessage({
      id,
      parts: [
        stepStart(),
        chainPart(3),
        textPart("First step."),
        stepStart(),
        chainPart(4),
        textPart("Second step."),
      ],
      timing: timing(2),
    }),
  ),
  segment(4, "segments.threeSteps", (id) =>
    assistantMessage({
      id,
      parts: [
        stepStart(),
        chainPart(5),
        stepStart(),
        chainPart(6),
        stepStart(),
        chainPart(7),
        textPart("Three steps, one trailing answer."),
      ],
      timing: timing(3),
    }),
  ),
  segment(5, "segments.timingShorterThanSteps", (id) =>
    assistantMessage({
      id,
      parts: [
        stepStart(),
        chainPart(8),
        stepStart(),
        chainPart(9),
        textPart("Two steps but only one recorded timing."),
      ],
      timing: timing(1),
    }),
  ),
  segment(6, "segments.noMetadata", (id) =>
    untimedAssistantMessage(id, [stepStart(), chainPart(10), textPart("No metadata at all.")]),
  ),
  segment(7, "segments.textChainText", (id) =>
    assistantMessage({
      id,
      parts: [
        stepStart(),
        textPart("Text before the chain."),
        chainPart(11),
        textPart("Text after the chain."),
      ],
      timing: timing(1),
    }),
  ),
  segment(8, "segments.chainOnly", (id) =>
    assistantMessage({ id, parts: [stepStart(), chainPart(12)], timing: timing(1) }),
  ),
  segment(9, "segments.whitespaceOnlyText", (id) =>
    assistantMessage({ id, parts: [stepStart(), textPart("   \n  ")], timing: timing(1) }),
  ),
  segment(10, "segments.inertPartsOnly", (id) =>
    assistantMessage({
      id,
      parts: [stepStart(), inertToolSchemasPart(13), inertManageConnectionsPart(14)],
      timing: timing(1),
    }),
  ),
];
