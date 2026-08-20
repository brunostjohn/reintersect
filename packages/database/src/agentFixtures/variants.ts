import type { AgentVariantSummary } from "./types";
import { createConnectionPart, multiChoicePart } from "./clientToolParts";
import { assistantMessage, messageTiming, stepStart, textPart } from "./messages";
import { labelPrompt } from "./prompts";
import { assertCuid2Shape } from "./types";
import { MDX_VARIANTS } from "./variantsMdx";
import { SEGMENT_VARIANTS } from "./variantsSegments";
import { ERROR_VARIANTS, MARKDOWN_VARIANTS, PROMPT_VARIANTS } from "./variantsText";
import {
  CREATE_CONNECTION_VARIANTS,
  FIXTURE_BASE_MS,
  MULTI_CHOICE_VARIANTS,
  MULTI_EXECUTE_VARIANTS,
  REASONING_VARIANTS,
  SEARCH_TOOLS_VARIANTS,
  WORKBENCH_VARIANTS,
} from "./variantsTools";

export const KITCHEN_SINK_CONVERSATION_ID = assertCuid2Shape("loadtestagentkitchensink");
export const PENDING_CHOICE_CONVERSATION_ID = assertCuid2Shape("loadtestagentpendingchoice");
export const PENDING_CONNECT_CONVERSATION_ID = assertCuid2Shape("loadtestagentpendingconnect");

export const ASSISTANT_VARIANTS = [
  ...REASONING_VARIANTS,
  ...SEARCH_TOOLS_VARIANTS,
  ...WORKBENCH_VARIANTS,
  ...MULTI_EXECUTE_VARIANTS,
  ...MULTI_CHOICE_VARIANTS,
  ...CREATE_CONNECTION_VARIANTS,
  ...ERROR_VARIANTS,
  ...MARKDOWN_VARIANTS,
  ...MDX_VARIANTS,
  ...SEGMENT_VARIANTS,
];

export { PROMPT_VARIANTS };

const allIds = [...ASSISTANT_VARIANTS, ...PROMPT_VARIANTS].map(({ id }) => id);

const duplicateId = allIds.find((id, index) => allIds.indexOf(id) !== index);

if (duplicateId !== undefined) {
  throw new Error(`Duplicate agent kitchen-sink variant id: ${duplicateId}`);
}

export const variantPromptId = (variantId: string) => assertCuid2Shape(`${variantId}u`);

export const AGENT_KITCHEN_SINK_MANIFEST: (AgentVariantSummary & {
  permalink: string;
  url: string;
})[] = [...ASSISTANT_VARIANTS, ...PROMPT_VARIANTS].map(({ id, group, name, role }) => ({
  id,
  group,
  name,
  role,
  permalink: `#agent-${id}`,
  url: `/agents/${KITCHEN_SINK_CONVERSATION_ID}#agent-${id}`,
}));

export const PENDING_CHOICE_MESSAGE_ID = assertCuid2Shape("ltkspendchoice1");
export const PENDING_CONNECT_MESSAGE_ID = assertCuid2Shape("ltkspendconnect1");

export const PENDING_CHOICE_PROMPT = labelPrompt(
  "Summarise my inbox, but check with me before you pick one.",
);

export const PENDING_CONNECT_PROMPT = labelPrompt(
  "Pull the issues assigned to me from Linear this sprint.",
);

export const pendingChoiceMessage = () =>
  assistantMessage({
    id: PENDING_CHOICE_MESSAGE_ID,
    parts: [
      stepStart(),
      textPart("Before I start, two quick questions."),
      multiChoicePart({
        state: "input-available",
        questionCount: 2,
        answers: [],
        ordinal: 90,
      }),
    ],
    timing: messageTiming({ startedAt: FIXTURE_BASE_MS, steps: 1, stepMs: 2400 }),
  });

export const pendingConnectMessage = () =>
  assistantMessage({
    id: PENDING_CONNECT_MESSAGE_ID,
    parts: [
      stepStart(),
      textPart("Linear is not connected yet, so I need your sign-in first."),
      createConnectionPart({
        state: "input-available",
        toolkitSlug: "linear",
        outcome: "connected",
        ordinal: 91,
      }),
    ],
    timing: messageTiming({ startedAt: FIXTURE_BASE_MS, steps: 1, stepMs: 2400 }),
  });
