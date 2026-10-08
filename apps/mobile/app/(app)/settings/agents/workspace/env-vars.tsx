import { AgentFeatureGate } from "@/components/agents/AgentFeatureGate";
import { AgentEnvironmentVariables } from "@/components/settings/agents/AgentEnvironmentVariables";

export default function WorkspaceAgentVariablesScreen() {
  return (
    <AgentFeatureGate returnTo="/settings">
      <AgentEnvironmentVariables workspace />
    </AgentFeatureGate>
  );
}
