import type { ReactNode } from "react";
import { cn, Text } from "@reintersect/ui-react-native";
import { Pressable } from "react-native";
import { guardMenuPress } from "@/components/menus/menuPressGuard";
import { haptics } from "@/lib/haptics";

export interface ChipProps {
  label: string;
  selected: boolean;
  onPress: () => void;
  leading?: ReactNode;
  trailing?: ReactNode;
  disabled?: boolean;
  testID?: string;
}

export const Chip = ({
  label,
  selected,
  onPress,
  leading,
  trailing,
  disabled = false,
  testID,
}: ChipProps) => (
  <Pressable
    testID={testID}
    disabled={disabled}
    onPress={guardMenuPress(() => {
      haptics.select();
      onPress();
    })}
    accessibilityRole="button"
    accessibilityLabel={label}
    accessibilityState={{ disabled, selected }}
    className={cn(
      "h-8 shrink-0 flex-row items-center gap-1.5 rounded-full border px-3 active:opacity-70",
      selected ? "border-foreground/20 bg-muted" : "border-border",
      disabled && "opacity-50",
    )}
  >
    {leading}
    <Text
      numberOfLines={1}
      className={cn(
        "max-w-48 text-[13px] leading-[18px]",
        selected ? "font-medium text-foreground" : "text-muted-foreground",
      )}
    >
      {label}
    </Text>
    {trailing}
  </Pressable>
);
