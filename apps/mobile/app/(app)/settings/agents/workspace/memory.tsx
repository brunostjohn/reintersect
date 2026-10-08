import { AgentFeatureGate } from "@/components/agents/AgentFeatureGate";
import { AgentMemory } from "@/components/settings/agents/AgentMemory";

export default function WorkspaceAgentMemoryScreen() {
  return (
    <AgentFeatureGate returnTo="/settings">
      <AgentMemory workspace />
    </AgentFeatureGate>
  );
}
