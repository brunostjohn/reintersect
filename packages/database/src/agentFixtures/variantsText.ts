import type { AgentErrorKind, AgentErrorPhase } from "./types";
import { agentErrorPart, resetsAtSeconds } from "./errors";
import {
  everyShikiBlock,
  heading,
  inlineFormatting,
  inlineMentions,
  katexBlock,
  katexInline,
  longTokenParagraph,
  markdownImage,
  mermaidFlowchart,
  mermaidSequence,
  nestedList,
  nestedQuote,
  prose,
  taskList,
  unterminatedFence,
  wideTable,
} from "./markdown";
import { assistantMessage, messageTiming, stepStart, textPart } from "./messages";
import { KITCHEN_SINK_PROMPTS } from "./prompts";
import { AGENT_ERROR_KINDS, variantId } from "./types";
import { FIXTURE_BASE_MS } from "./variantsTools";

const STEP_MS = 5200;

const timedText = (id: string, ordinal: number, text: string) =>
  assistantMessage({
    id,
    parts: [stepStart(), textPart(text)],
    timing: messageTiming({
      startedAt: FIXTURE_BASE_MS + ordinal * 60_000,
      steps: 1,
      stepMs: STEP_MS,
    }),
  });

const MARKDOWN_BLOCKS: { name: string; text: string }[] = [
  { name: "prose.long", text: prose({ paragraphs: 6, seed: 1 }) },
  { name: "prose.heading", text: `${heading(1)}\n\n${prose({ paragraphs: 3, seed: 2 })}` },
  { name: "code.everyLanguage", text: everyShikiBlock(1) },
  { name: "table.wide", text: wideTable(12) },
  { name: "list.nested", text: nestedList(6) },
  { name: "quote.nested", text: nestedQuote(3) },
  { name: "list.task", text: taskList() },
  { name: "math.katex", text: `${katexInline()}\n\n${katexBlock()}` },
  { name: "mermaid.flowchart", text: mermaidFlowchart() },
  { name: "mermaid.sequence", text: mermaidSequence() },
  { name: "media.imageAndMarks", text: `${markdownImage(4)}\n\n${inlineFormatting()}` },
  { name: "text.mentions", text: inlineMentions() },
  { name: "text.overflow", text: `${longTokenParagraph()}\n\n${unterminatedFence()}` },
];

export const MARKDOWN_VARIANTS = MARKDOWN_BLOCKS.map(({ name, text }, index) => {
  const ordinal = index + 1;
  const id = variantId("markdown", ordinal);

  return {
    id,
    group: "markdown" as const,
    name: `markdown.${name}`,
    role: "assistant" as const,
    message: timedText(id, ordinal, text),
  };
});

const resetsAtFromNow = (offsetMinutes: number) =>
  resetsAtSeconds({ fromMs: Date.now(), offsetMinutes });

interface ErrorCase {
  name: string;
  kind: AgentErrorKind;
  phase: AgentErrorPhase;
  extras?: Parameters<typeof agentErrorPart>[0]["extras"];
}

const ERROR_CASES: ErrorCase[] = [
  ...AGENT_ERROR_KINDS.map((kind) => ({ name: `${kind}.failed`, kind, phase: "failed" as const })),
  {
    name: "rateLimit.retrying.progressAndReset",
    kind: "provider-rate-limit",
    phase: "retrying",
    extras: { attempt: 2, maxAttempts: 3, resetsAt: resetsAtFromNow(45) },
  },
  {
    name: "overloaded.retrying.progressOnly",
    kind: "provider-overloaded",
    phase: "retrying",
    extras: { attempt: 1, maxAttempts: 3 },
  },
  {
    name: "usageLimit.retrying.resetOnly",
    kind: "provider-usage-limit",
    phase: "retrying",
    extras: { resetsAt: resetsAtFromNow(240) },
  },
  {
    name: "unavailable.retrying.bare",
    kind: "provider-unavailable",
    phase: "retrying",
  },
  {
    name: "overloaded.recovered",
    kind: "provider-overloaded",
    phase: "recovered",
  },
  {
    name: "internal.recovered",
    kind: "internal",
    phase: "recovered",
  },
];

export const ERROR_VARIANTS = ERROR_CASES.map(({ name, kind, phase, extras }, index) => {
  const ordinal = index + 1;
  const id = variantId("error", ordinal);

  return {
    id,
    group: "error" as const,
    name: `error.${name}`,
    role: "assistant" as const,
    message: assistantMessage({
      id,
      parts: [
        stepStart(),
        textPart(`Attempting the turn that ends in \`${kind}\` / \`${phase}\`.`),
        agentErrorPart({ kind, phase, extras }),
      ],
      timing: messageTiming({
        startedAt: FIXTURE_BASE_MS + ordinal * 60_000,
        steps: 1,
        stepMs: STEP_MS,
      }),
    }),
  };
});

export const PROMPT_VARIANTS = Object.entries(KITCHEN_SINK_PROMPTS).map(([name, build], index) => ({
  id: variantId("prompt", index + 1),
  group: "prompt" as const,
  name: `prompt.${name}`,
  role: "user" as const,
  content: build(),
}));
