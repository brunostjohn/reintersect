import { AgentFeatureGate } from "@/components/agents/AgentFeatureGate";
import { AgentConnections } from "@/components/settings/agents/AgentConnections";

export default function PersonalAgentConnectionsScreen() {
  return (
    <AgentFeatureGate returnTo="/settings">
      <AgentConnections />
    </AgentFeatureGate>
  );
}
