import { m } from "@reintersect/copy/messages";
import { Button, Text } from "@reintersect/ui-react-native";
import { RotateCw } from "lucide-react-native";
import { View } from "react-native";
import { Icon } from "@/components/native/Icon";

interface PanelMessageProps {
  title: string;
  body?: string;
}

export const PanelMessage = ({ title, body }: PanelMessageProps) => (
  <View accessibilityRole="summary" className="flex-1 items-center justify-center gap-2 px-6 pb-16">
    <Text
      lineBreakStrategyIOS="push-out"
      className="text-center font-medium text-[15px] text-foreground leading-5"
    >
      {title}
    </Text>
    {body === undefined ? null : (
      <Text
        lineBreakStrategyIOS="push-out"
        className="max-w-xs text-center text-[15px] text-muted-foreground leading-5"
      >
        {body}
      </Text>
    )}
  </View>
);

interface PanelErrorStateProps {
  onRetry: () => void;
  message?: string;
}

export const PanelErrorState = ({
  onRetry,
  message = m.agents_panel_load_failed(),
}: PanelErrorStateProps) => (
  <View accessibilityRole="alert" className="flex-1 items-center justify-center gap-3 px-6 pb-16">
    <Text className="text-center text-[15px] text-muted-foreground leading-5">{message}</Text>
    <Button variant="outline" size="sm" onPress={onRetry} className="flex-row gap-1.5">
      <Icon icon={RotateCw} size={14} tone="label" />
      <Text>{m.common_actions_retry()}</Text>
    </Button>
  </View>
);
