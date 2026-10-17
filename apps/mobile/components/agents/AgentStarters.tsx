import type { ReactNode } from "react";
import { useState } from "react";
import Animated, { useReducedMotion } from "react-native-reanimated";
import { AgentContinuitySection } from "@/components/agents/AgentContinuitySection";
import { AgentStarterSection } from "@/components/agents/AgentStarterSection";
import { useAgentSuggestions } from "@/components/agents/starters/useAgentSuggestions";
import { PRESENCE_SLOW_MS, presenceFadeIn } from "@/components/native/presenceMotion";

export interface AgentStartersProps {
  onPick: (text: string) => void;
  startersHidden?: boolean;
}

interface LateSectionProps {
  readonly late: boolean;
  readonly children: ReactNode;
}

const LateSection = ({ late, children }: LateSectionProps) => {
  const reduceMotion = useReducedMotion();

  return (
    <Animated.View entering={late ? presenceFadeIn(reduceMotion, PRESENCE_SLOW_MS) : undefined}>
      {children}
    </Animated.View>
  );
};

type Suggestions = ReturnType<typeof useAgentSuggestions>;

const StarterSections = ({ suggestions }: { readonly suggestions: Suggestions }) => {
  const reduceMotion = useReducedMotion();
  const showContinuity = suggestions.continuity.length > 0;
  const [mountedWith] = useState({
    continuity: showContinuity,
    starters: suggestions.starters !== null,
  });

  return (
    <Animated.View
      testID="agentNewEmptyState"
      className="gap-8"
      entering={
        suggestions.revealInstantly ? undefined : presenceFadeIn(reduceMotion, PRESENCE_SLOW_MS)
      }
    >
      {showContinuity ? (
        <LateSection late={!mountedWith.continuity}>
          <AgentContinuitySection
            rows={suggestions.continuity}
            hasMore={suggestions.hasMoreContinuity}
            onOpen={suggestions.openRow}
            onDismiss={suggestions.dismissRow}
          />
        </LateSection>
      ) : null}
      {suggestions.starters === null ? null : (
        <LateSection late={!mountedWith.starters}>
          <AgentStarterSection
            starters={suggestions.starters}
            alone={!showContinuity}
            githubHint={suggestions.githubHint}
            onPick={suggestions.pickStarter}
            onDismiss={suggestions.dismissStarter}
            onShuffle={suggestions.shuffle}
          />
        </LateSection>
      )}
    </Animated.View>
  );
};

export const AgentStarters = ({ onPick, startersHidden = false }: AgentStartersProps) => {
  const suggestions = useAgentSuggestions({ startersHidden, onPickStarter: onPick });

  if (!suggestions.ready) return null;
  if (suggestions.continuity.length === 0 && suggestions.starters === null) return null;

  return <StarterSections suggestions={suggestions} />;
};
