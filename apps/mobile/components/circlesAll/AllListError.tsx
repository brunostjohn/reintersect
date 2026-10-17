import { m } from "@reintersect/copy/messages";
import { Text } from "@reintersect/ui-react-native";
import { CircleAlert } from "lucide-react-native";
import { View } from "react-native";
import { Icon } from "@/components/native/Icon";
import { SettingsButton } from "@/components/settings/SettingsButton";

export interface AllListErrorProps {
  message: string;
  onRetry: () => void;
}

export const AllListError = ({ message, onRetry }: AllListErrorProps) => (
  <View accessibilityRole="alert" className="items-start gap-3 py-2">
    <View className="flex-row items-center gap-2">
      <Icon icon={CircleAlert} size={16} tone="destructive" />
      <Text className="shrink text-muted-foreground text-sm">{message}</Text>
    </View>
    <SettingsButton
      label={m.common_actions_try_again()}
      variant="secondary"
      size="sm"
      onPress={onRetry}
    />
  </View>
);
