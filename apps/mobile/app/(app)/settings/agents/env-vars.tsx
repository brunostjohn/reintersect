import { AgentFeatureGate } from "@/components/agents/AgentFeatureGate";
import { AgentEnvironmentVariables } from "@/components/settings/agents/AgentEnvironmentVariables";

export default function PersonalAgentVariablesScreen() {
  return (
    <AgentFeatureGate returnTo="/settings">
      <AgentEnvironmentVariables />
    </AgentFeatureGate>
  );
}
