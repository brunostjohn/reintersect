import { AgentFeatureGate } from "@/components/agents/AgentFeatureGate";
import { AgentMemory } from "@/components/settings/agents/AgentMemory";

export default function PersonalAgentMemoryScreen() {
  return (
    <AgentFeatureGate returnTo="/settings">
      <AgentMemory />
    </AgentFeatureGate>
  );
}
