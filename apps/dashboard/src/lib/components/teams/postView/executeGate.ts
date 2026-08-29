import type { ModelProvider } from "@reintersect/database";
import type { ModelProviderBlock } from "$lib/components/agents/hooks/useModelProviderGate.svelte";
import type { AgentNounForms } from "$lib/preferences/types";
import { providerDisplayName } from "$lib/components/ui/settings/parts/agents/providerRow";

interface ExecuteGateCopyOptions {
  blockedBy: ModelProviderBlock | undefined;
  staleProviders: readonly ModelProvider[];
  agentNoun: AgentNounForms;
}

export const getExecuteBlockedReason = ({
  blockedBy,
  staleProviders,
  agentNoun,
}: ExecuteGateCopyOptions) => {
  if (blockedBy === "none") {
    return `${agentNoun.titlePlural} run on your own Claude or ChatGPT plan. Connect a provider in Settings › ${agentNoun.titlePlural} to execute.`;
  }

  if (blockedBy === "stale") {
    return `${staleProviders.map(providerDisplayName).join(" and ")} rejected your saved credentials, so ${agentNoun.lowerPlural} can't run until you sign in again.`;
  }

  return undefined;
};
