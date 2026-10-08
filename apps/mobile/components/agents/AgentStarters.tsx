import { View } from "react-native";
import { AgentContinuitySection } from "@/components/agents/AgentContinuitySection";
import { AgentStarterSection } from "@/components/agents/AgentStarterSection";
import { useAgentSuggestions } from "@/components/agents/starters/useAgentSuggestions";

export interface AgentStartersProps {
  onPick: (text: string) => void;
  startersHidden?: boolean;
}

export const AgentStarters = ({ onPick, startersHidden = false }: AgentStartersProps) => {
  const suggestions = useAgentSuggestions({ startersHidden, onPickStarter: onPick });
  const showContinuity = suggestions.continuity.length > 0;

  if (!showContinuity && suggestions.starters === null) return null;

  return (
    <View testID="agentNewEmptyState" className="gap-8">
      {showContinuity ? (
        <AgentContinuitySection
          rows={suggestions.continuity}
          hasMore={suggestions.hasMoreContinuity}
          onOpen={suggestions.openRow}
          onDismiss={suggestions.dismissRow}
        />
      ) : null}
      {suggestions.starters === null ? null : (
        <AgentStarterSection
          starters={suggestions.starters}
          alone={!showContinuity}
          githubHint={suggestions.githubHint}
          onPick={suggestions.pickStarter}
          onDismiss={suggestions.dismissStarter}
          onShuffle={suggestions.shuffle}
        />
      )}
    </View>
  );
};
