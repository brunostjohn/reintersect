import type { LucideIcon } from "lucide-react-native";
import { cn, Text } from "@reintersect/ui-react-native";
import { Pressable } from "react-native";
import { Icon } from "@/components/native/Icon";

const TABULAR = { fontVariant: ["tabular-nums" as const] };

export interface AuthTextActionProps {
  label: string;
  onPress: () => void;
  icon?: LucideIcon;
  align?: "center" | "start";
  disabled?: boolean;
  accessibilityLabel?: string;
  testID?: string;
}

export const AuthTextAction = ({
  label,
  onPress,
  icon,
  align = "center",
  disabled = false,
  accessibilityLabel,
  testID,
}: AuthTextActionProps) => (
  <Pressable
    testID={testID}
    accessibilityRole="button"
    accessibilityLabel={accessibilityLabel}
    accessibilityState={{ disabled }}
    disabled={disabled}
    hitSlop={4}
    onPress={onPress}
    className={cn(
      "min-h-11 flex-row items-center justify-center gap-2 active:opacity-60",
      align === "center" ? "self-center px-2" : "self-start",
      disabled && "opacity-50",
    )}
  >
    {icon === undefined ? null : <Icon icon={icon} size={16} />}
    <Text className="text-muted-foreground text-sm" style={TABULAR}>
      {label}
    </Text>
  </Pressable>
);
