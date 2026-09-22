import type { ProviderOptions } from "@ai-sdk/provider-utils";
import type { ReasoningEffort } from "#schema/modelDetails";

export const claudeCodeProviderOptions = (reasoningEffort?: ReasoningEffort): ProviderOptions =>
  reasoningEffort === "max" ? { anthropic: { effort: "max", thinking: { type: "adaptive" } } } : {};
