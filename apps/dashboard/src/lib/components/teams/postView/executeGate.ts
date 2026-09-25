import type { ModelProvider } from "@reintersect/database";
import type { ModelProviderBlock } from "$lib/components/agents/hooks/useModelProviderGate.svelte";
import type { AgentNounForms } from "$lib/preferences/types";
import { m } from "@reintersect/copy/messages";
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
    return m.circles_execute_blocked_no_provider({ nounTitlePlural: agentNoun.titlePlural });
  }

  if (blockedBy === "stale") {
    return m.circles_execute_blocked_stale({
      providers: staleProviders.map(providerDisplayName).join(" and "),
      nounPlural: agentNoun.lowerPlural,
    });
  }

  return undefined;
};
