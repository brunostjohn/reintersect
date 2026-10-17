import type { LucideIcon } from "lucide-react-native";
import { cn, Text } from "@reintersect/ui-react-native";
import { Check } from "lucide-react-native";
import { Pressable } from "react-native";
import { Icon } from "@/components/native/Icon";

export interface WhenRowProps {
  readonly label: string;
  readonly onPress: () => void;
  readonly icon?: LucideIcon;
  readonly checked?: boolean;
  readonly preview?: boolean;
  readonly testID?: string;
}

const WHEN_ROW_ICON_SIZE = 20;

export const WhenRow = ({
  label,
  onPress,
  icon,
  checked = false,
  preview = false,
  testID,
}: WhenRowProps) => (
  <Pressable
    testID={testID}
    onPress={onPress}
    accessibilityRole="button"
    accessibilityLabel={label}
    accessibilityState={{ selected: checked }}
    className="min-h-11 flex-row items-center gap-2 rounded-lg px-3 py-2.5 active:bg-muted/50"
  >
    {icon === undefined ? null : <Icon icon={icon} size={WHEN_ROW_ICON_SIZE} tone="label" />}
    <Text
      numberOfLines={1}
      className={cn(
        "min-w-0 flex-1 text-[16px] text-foreground leading-5",
        preview && "font-medium tabular-nums",
      )}
    >
      {label}
    </Text>
    {checked ? <Icon icon={Check} size={WHEN_ROW_ICON_SIZE} tone="label" /> : null}
  </Pressable>
);
