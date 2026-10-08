import { AgentFeatureGate } from "@/components/agents/AgentFeatureGate";
import { AgentConnections } from "@/components/settings/agents/AgentConnections";

export default function WorkspaceAgentConnectionsBrowseScreen() {
  return (
    <AgentFeatureGate returnTo="/settings">
      <AgentConnections workspace browse />
    </AgentFeatureGate>
  );
}
