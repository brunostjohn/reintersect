import type { LucideIcon } from "lucide-react-native";
import { Button, cn, Text } from "@reintersect/ui-react-native";
import { View } from "react-native";
import { Icon } from "@/components/native/Icon";

export interface EmptyStateAction {
  label: string;
  onPress: () => void;
}

export interface EmptyStateProps {
  icon?: LucideIcon;
  message: string;
  detail?: string;
  action?: EmptyStateAction;
  size?: "default" | "compact";
  testID?: string;
}

export const EmptyState = ({
  icon,
  message,
  detail,
  action,
  size = "default",
  testID,
}: EmptyStateProps) => (
  <View
    testID={testID}
    className={cn("items-center gap-1.5 px-10", size === "compact" ? "py-6" : "py-16")}
  >
    {icon === undefined ? null : (
      <View className="mb-1.5">
        <Icon icon={icon} size={size === "compact" ? 20 : 24} tone="tertiary" strokeWidth={1.75} />
      </View>
    )}
    <Text
      lineBreakStrategyIOS="push-out"
      className="text-center text-[15px] text-muted-foreground leading-5"
    >
      {message}
    </Text>
    {detail === undefined ? null : (
      <Text
        lineBreakStrategyIOS="push-out"
        className="text-center text-[13px] text-muted-foreground leading-[18px]"
      >
        {detail}
      </Text>
    )}
    {action === undefined ? null : (
      <Button variant="outline" size="sm" onPress={action.onPress} className="mt-3">
        <Text>{action.label}</Text>
      </Button>
    )}
  </View>
);
