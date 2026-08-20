import type { JSONContent } from "@tiptap/core";
import type { UIMessage } from "ai";

export type ToolPartState =
  | "input-streaming"
  | "input-available"
  | "approval-requested"
  | "approval-responded"
  | "output-available"
  | "output-error"
  | "output-denied";

export const TOOL_PART_STATES = [
  "input-streaming",
  "input-available",
  "approval-requested",
  "approval-responded",
  "output-available",
  "output-error",
  "output-denied",
] as const satisfies readonly ToolPartState[];

export type AgentModelProvider = "OpenAICodex" | "AnthropicClaudeCode";

export type AgentErrorKind =
  | "provider-overloaded"
  | "provider-rate-limit"
  | "provider-usage-limit"
  | "provider-credentials"
  | "provider-billing"
  | "provider-rejected"
  | "provider-unavailable"
  | "internal";

export const AGENT_ERROR_KINDS = [
  "provider-overloaded",
  "provider-rate-limit",
  "provider-usage-limit",
  "provider-credentials",
  "provider-billing",
  "provider-rejected",
  "provider-unavailable",
  "internal",
] as const satisfies readonly AgentErrorKind[];

export type AgentErrorPhase = "retrying" | "recovered" | "failed";

export interface AgentErrorData {
  kind: AgentErrorKind;
  phase: AgentErrorPhase;
  provider: AgentModelProvider | null;
  title: string;
  detail?: string;
  resetsAt?: number;
  attempt?: number;
  maxAttempts?: number;
  nextAttemptAt?: number;
  retryable: boolean;
}

export interface AgentStepTiming {
  startedAt: number;
  finishedAt: number;
}

export interface AgentMessageTiming {
  startedAt: number;
  finishedAt?: number;
  steps: AgentStepTiming[];
}

export interface AgentFixtureMetadata {
  timing?: AgentMessageTiming;
}

export type AgentFixtureDataParts = {
  agentError: AgentErrorData;
  userContent: JSONContent;
};

export type AgentFixtureMessage = UIMessage<AgentFixtureMetadata, AgentFixtureDataParts>;

export type AgentFixturePart = AgentFixtureMessage["parts"][number];

export type VariantGroup =
  | "reasoning"
  | "searchTools"
  | "workbench"
  | "multiExecute"
  | "multiChoice"
  | "createConnection"
  | "error"
  | "markdown"
  | "mdx"
  | "segments"
  | "prompt";

export const VARIANT_GROUP_CODES = {
  reasoning: "rs",
  searchTools: "st",
  workbench: "wb",
  multiExecute: "mx",
  multiChoice: "mc",
  createConnection: "cc",
  error: "er",
  markdown: "md",
  mdx: "dx",
  segments: "sg",
  prompt: "um",
} as const satisfies Record<VariantGroup, string>;

export interface AgentVariantSummary {
  id: string;
  group: VariantGroup;
  name: string;
  role: "assistant" | "user";
}

const CUID2_SHAPE = /^[0-9a-z]{2,32}$/;

export const assertCuid2Shape = (id: string) => {
  if (!CUID2_SHAPE.test(id)) {
    throw new Error(`Agent fixture id is not cuid2-shaped and Zero mutators will reject it: ${id}`);
  }

  return id;
};

export const variantId = (group: VariantGroup, ordinal: number) =>
  assertCuid2Shape(`ltks${VARIANT_GROUP_CODES[group]}${String(ordinal).padStart(2, "0")}`);
