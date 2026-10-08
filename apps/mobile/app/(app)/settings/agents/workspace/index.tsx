import { AgentFeatureGate } from "@/components/agents/AgentFeatureGate";
import { AgentOverview } from "@/components/settings/agents/AgentOverview";

export default function WorkspaceAgentSettingsScreen() {
  return (
    <AgentFeatureGate returnTo="/settings">
      <AgentOverview workspace />
    </AgentFeatureGate>
  );
}
