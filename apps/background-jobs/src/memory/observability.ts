import type {
  AgentMemoryExtractionMode,
  AgentMemoryExtractionTrigger,
  AiEventProperties,
} from "@reintersect/effect/services";
import type { GenerationObservability } from "#ai/generationObservability";
import {
  MEMORY_PIPELINE_VERSION,
  type MemoryExtractionSourceKind,
} from "@reintersect/agent-memory";

export const MEMORY_MODEL_RETRY_POLICY_VERSION = "2026-09-15.1";

export type MemoryGenerationStage = "extraction" | "profile" | "consolidation";

export type MemoryGenerationCall = "initial" | "repair";

export interface MemoryGenerationObservabilityOptions {
  readonly stage: MemoryGenerationStage;
  readonly call: MemoryGenerationCall;
  readonly promptVersion: string;
  readonly reasoningEffort: string | undefined;
  readonly mode?: AgentMemoryExtractionMode;
  readonly sourceKind?: MemoryExtractionSourceKind;
  readonly trigger?: AgentMemoryExtractionTrigger;
}

export const memoryGenerationProperties = ({
  stage,
  call,
  reasoningEffort,
  mode,
  sourceKind,
  trigger,
}: MemoryGenerationObservabilityOptions): AiEventProperties => ({
  feature: "agent-memory",
  memory_stage: stage,
  memory_call: call,
  memory_mode: mode,
  memory_source_kind: sourceKind,
  memory_trigger: trigger,
  reasoning_effort: reasoningEffort,
  pipeline_version: MEMORY_PIPELINE_VERSION,
  retry_policy_version: MEMORY_MODEL_RETRY_POLICY_VERSION,
});

export const memoryGenerationObservability = (
  options: MemoryGenerationObservabilityOptions,
): GenerationObservability => ({
  spanName: `memory_${options.stage}_${options.call}`,
  prompt: { name: `memory-${options.stage}-${options.call}`, version: options.promptVersion },
  properties: memoryGenerationProperties(options),
});
