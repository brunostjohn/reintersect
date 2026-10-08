import { AgentFeatureGate } from "@/components/agents/AgentFeatureGate";
import { AgentConnections } from "@/components/settings/agents/AgentConnections";

export default function PersonalAgentConnectionsBrowseScreen() {
  return (
    <AgentFeatureGate returnTo="/settings">
      <AgentConnections browse />
    </AgentFeatureGate>
  );
}
