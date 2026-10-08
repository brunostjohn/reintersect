import { m } from "@reintersect/copy/messages";
import { Text } from "@reintersect/ui-react-native";
import { TriangleAlert } from "lucide-react-native";
import { Pressable, View } from "react-native";
import { AgentScreenSkeleton } from "@/components/agents/AgentTranscriptSkeleton";
import { ListError } from "@/components/ListError";
import { Icon } from "@/components/native/Icon";

interface AgentConversationRecoveryProps {
  message: string;
  onRetry: () => void;
  blocking?: boolean;
  loading?: boolean;
}

export const AgentConversationRecovery = ({
  message,
  onRetry,
  blocking = false,
  loading = false,
}: AgentConversationRecoveryProps) => {
  if (loading) return <AgentScreenSkeleton />;
  if (blocking)
    return (
      <View className="flex-1 justify-center bg-background">
        <ListError
          message={message}
          action={{ label: m.common_actions_retry(), onPress: onRetry }}
        />
      </View>
    );
  return (
    <Pressable
      accessibilityRole="button"
      onPress={onRetry}
      className="min-h-11 flex-row items-center gap-2 active:opacity-60"
    >
      <Icon icon={TriangleAlert} size={14} tone="destructive" />
      <Text className="shrink text-destructive text-footnote">{message}</Text>
      <Text className="font-medium text-footnote text-foreground">{m.common_actions_retry()}</Text>
    </Pressable>
  );
};
