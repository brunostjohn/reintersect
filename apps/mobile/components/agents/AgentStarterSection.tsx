import type { DealtStarter } from "@/components/agents/starters/types";
import type { GithubHint } from "@/components/agents/starters/useAgentSuggestions";
import { m } from "@reintersect/copy/messages";
import { Text } from "@reintersect/ui-react-native";
import { useRouter } from "expo-router";
import { Shuffle } from "lucide-react-native";
import { Pressable, View } from "react-native";
import { AgentStarterCard } from "@/components/agents/AgentStarterCard";
import { AgentSuggestionHeading } from "@/components/agents/AgentSuggestionHeading";
import { Icon } from "@/components/native/Icon";
import { useAgentNoun } from "@/hooks/useAgentNoun";
import { haptics } from "@/lib/haptics";

const ShuffleButton = ({ onPress }: { onPress: () => void }) => (
  <Pressable
    testID="agentStarterShuffle"
    accessibilityRole="button"
    hitSlop={8}
    onPress={() => {
      haptics.select();
      onPress();
    }}
    className="flex-row items-center gap-1.5 active:opacity-60"
  >
    <Icon icon={Shuffle} size={14} tone="secondary" />
    <Text className="text-footnote text-muted-foreground">{m.agents_starter_shuffle()}</Text>
  </Pressable>
);

const GithubHintLine = ({ hint }: { hint: GithubHint }) => {
  const router = useRouter();
  const noun = useAgentNoun();

  if (hint === "ask") {
    return (
      <Text className="px-1 text-footnote text-muted-foreground">
        {m.agents_starter_github_ask_admin({ nounPlural: noun.lowerPlural })}
      </Text>
    );
  }

  return (
    <Text className="px-1 text-footnote text-muted-foreground">
      <Text
        accessibilityRole="link"
        className="text-footnote text-muted-foreground underline"
        onPress={() => router.push("/settings/integrations/github")}
      >
        {m.common_actions_connect_github()}
      </Text>{" "}
      {m.agents_starter_github_connect_suffix({ noun: noun.lower })}
    </Text>
  );
};

export interface AgentStarterSectionProps {
  starters: ReadonlyArray<DealtStarter>;
  alone: boolean;
  githubHint: GithubHint | undefined;
  onPick: (starter: DealtStarter) => void;
  onDismiss: (starter: DealtStarter) => void;
  onShuffle: () => void;
}

export const AgentStarterSection = ({
  starters,
  alone,
  githubHint,
  onPick,
  onDismiss,
  onShuffle,
}: AgentStarterSectionProps) => (
  <View testID="agentStarterSection" className="gap-3">
    <AgentSuggestionHeading
      title={alone ? m.agents_starter_heading_alone() : m.agents_starter_heading_with_continuity()}
      trailing={<ShuffleButton onPress={onShuffle} />}
    />
    {starters.length === 0 ? (
      <Text className="px-1 text-footnote text-muted-foreground">
        {m.agents_starter_exhausted()}
      </Text>
    ) : null}
    {starters.map((starter) => (
      <AgentStarterCard key={starter.key} starter={starter} onPick={onPick} onDismiss={onDismiss} />
    ))}
    {githubHint === undefined ? null : <GithubHintLine hint={githubHint} />}
  </View>
);
