import { Stack } from "expo-router";
import { AgentListScreen } from "@/components/agents/AgentListScreen";
import { useAgentNoun } from "@/hooks/useAgentNoun";

export default function AgentsScreen() {
  const agentNoun = useAgentNoun();
  return (
    <>
      <Stack.Screen options={{ title: agentNoun.titlePlural, headerLargeTitle: true }} />
      <AgentListScreen />
    </>
  );
}
