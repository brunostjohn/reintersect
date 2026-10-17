import { m } from "@reintersect/copy/messages";
import { Stack, useRouter } from "expo-router";
import { CircleAlert, MessageSquareDashed } from "lucide-react-native";
import { View } from "react-native";
import { EmptyState } from "@/components/EmptyState";

export interface PaneUnavailableProps {
  kind: "missing" | "error";
  onRetry: () => void;
}

export const PaneUnavailable = ({ kind, onRetry }: PaneUnavailableProps) => {
  const router = useRouter();

  return (
    <View
      accessibilityRole={kind === "error" ? "alert" : undefined}
      className="flex-1 items-center justify-center bg-background"
      testID={`paneUnavailable-${kind}`}
    >
      <Stack.Screen options={{ title: "" }} />
      {kind === "error" ? (
        <EmptyState
          icon={CircleAlert}
          message={m.circle_chat_pane_load_failed()}
          action={{ label: m.common_actions_try_again(), onPress: onRetry }}
        />
      ) : (
        <EmptyState
          icon={MessageSquareDashed}
          message={m.circle_chat_pane_missing_title()}
          detail={m.circle_chat_pane_missing_body()}
          action={{ label: m.common_actions_go_back(), onPress: () => router.back() }}
        />
      )}
    </View>
  );
};
