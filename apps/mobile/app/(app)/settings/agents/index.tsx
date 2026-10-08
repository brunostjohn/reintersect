import { AgentFeatureGate } from "@/components/agents/AgentFeatureGate";
import { AgentOverview } from "@/components/settings/agents/AgentOverview";

export default function PersonalAgentSettingsScreen() {
  return (
    <AgentFeatureGate returnTo="/settings">
      <AgentOverview />
    </AgentFeatureGate>
  );
}
