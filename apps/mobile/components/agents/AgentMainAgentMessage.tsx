import { m } from "@reintersect/copy/messages";
import { Text } from "@reintersect/ui-react-native";
import { CornerDownRight } from "lucide-react-native";
import { View } from "react-native";
import { AgentMarkdown } from "@/components/agents/AgentMarkdown";
import { Icon } from "@/components/native/Icon";

const CARD_STYLE = { borderCurve: "continuous" } as const;

export const AgentMainAgentMessage = ({ text }: { text: string }) => {
  const content = text.trim();

  if (content === "") return null;
  return (
    <View className="pt-3.5 pb-1.5">
      <View
        accessibilityRole="summary"
        className="gap-1 rounded-lg border border-border/70 bg-muted/30 px-3.5 py-2.5"
        style={CARD_STYLE}
      >
        <View className="flex-row items-center gap-1.5">
          <Icon icon={CornerDownRight} size={14} tone="secondary" />
          <Text className="font-medium text-caption1 text-muted-foreground">
            {m.agents_activity_main_agent_message()}
          </Text>
        </View>
        <AgentMarkdown content={content} tone="compact" />
      </View>
    </View>
  );
};
