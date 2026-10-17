import { m } from "@reintersect/copy/messages";
import { Text } from "@reintersect/ui-react-native";
import { Lock } from "lucide-react-native";
import { Switch, View } from "react-native";
import { Icon } from "@/components/native/Icon";
import { useTheme } from "@/hooks/useTheme";

export interface PrivateCircleSwitchProps {
  readonly value: boolean;
  readonly onChange: (value: boolean) => void;
  readonly disabled: boolean;
}

export const PrivateCircleSwitch = ({ value, onChange, disabled }: PrivateCircleSwitchProps) => {
  const theme = useTheme();

  return (
    <View className="mx-4 mt-5 flex-row items-center justify-between gap-4">
      <View className="min-w-0 flex-1 gap-1">
        <View className="flex-row items-center gap-2">
          <Icon icon={Lock} size={16} tone="secondary" />
          <Text className="font-medium text-sm">{m.sidebar_circles_form_private_label()}</Text>
        </View>
        <Text className="text-muted-foreground text-sm">
          {m.sidebar_circles_form_private_hint()}
        </Text>
      </View>
      <Switch
        testID="newCirclePrivateSwitch"
        value={value}
        disabled={disabled}
        accessibilityLabel={m.sidebar_circles_form_private_label()}
        accessibilityHint={m.sidebar_circles_form_private_hint()}
        style={{ opacity: disabled ? 0.4 : 1 }}
        trackColor={{ true: theme.brand }}
        thumbColor={value ? theme.brandForeground : undefined}
        onValueChange={onChange}
      />
    </View>
  );
};
