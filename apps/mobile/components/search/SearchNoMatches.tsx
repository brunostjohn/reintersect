import type { SearchScope } from "@/lib/meilisearch/types";
import { m } from "@reintersect/copy/messages";
import { Text } from "@reintersect/ui-react-native";
import { useAgentNoun } from "@/hooks/useAgentNoun";

export interface SearchNoMatchesProps {
  query: string;
  scope: SearchScope;
  agents: boolean;
}

const noMatchesCopy = (scope: SearchScope) =>
  scope === "calls"
    ? {
        prefix: m.palette_results_no_calls_prefix(),
        suffix: m.palette_results_no_calls_suffix(),
      }
    : {
        prefix: m.palette_results_no_matches_prefix(),
        suffix: m.palette_results_no_matches_suffix(),
      };

export const SearchNoMatches = ({ query, scope, agents }: SearchNoMatchesProps) => {
  const agentNoun = useAgentNoun();
  const copy = noMatchesCopy(scope);
  const hint = agents
    ? m.palette_results_hint_with_agent({ noun: agentNoun.lower })
    : m.palette_results_hint();

  return (
    <Text
      testID="searchNoResults"
      accessibilityLiveRegion="polite"
      className="px-4 pt-3 text-[15px] text-muted-foreground leading-5"
    >
      {copy.prefix}
      <Text className="text-[15px] text-foreground leading-5">{query}</Text>
      {copy.suffix} {hint}
    </Text>
  );
};
