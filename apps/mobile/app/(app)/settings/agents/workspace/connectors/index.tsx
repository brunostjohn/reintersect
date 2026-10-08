import { AgentFeatureGate } from "@/components/agents/AgentFeatureGate";
import { AgentConnections } from "@/components/settings/agents/AgentConnections";

export default function WorkspaceAgentConnectionsScreen() {
  return (
    <AgentFeatureGate returnTo="/settings">
      <AgentConnections workspace />
    </AgentFeatureGate>
  );
}
