import type { ReactNode } from "react";
import { cn, Text } from "@reintersect/ui-react-native";
import { Pressable } from "react-native";
import { haptics } from "@/lib/haptics";

export type ViewPillVariant = "tab" | "chip";

export interface ViewPillProps {
  label: string;
  selected: boolean;
  onPress: () => void;
  variant?: ViewPillVariant;
  leading?: ReactNode;
  trailing?: string;
  testID?: string;
}

const pillClass = (variant: ViewPillVariant, selected: boolean) => {
  if (variant === "chip") {
    return cn("max-w-full border", selected ? "border-foreground/50 bg-muted" : "border-border");
  }

  return selected ? "bg-muted" : "active:bg-muted/60";
};

const labelClass = (variant: ViewPillVariant, selected: boolean) => {
  if (selected) return "text-foreground";

  return variant === "chip" ? "text-foreground/80" : "text-muted-foreground";
};

export const ViewPill = ({
  label,
  selected,
  onPress,
  variant = "tab",
  leading,
  trailing,
  testID,
}: ViewPillProps) => (
  <Pressable
    testID={testID}
    accessibilityRole="button"
    accessibilityLabel={trailing === undefined ? label : `${label} ${trailing}`}
    accessibilityState={{ selected }}
    onPress={() => {
      haptics.select();
      onPress();
    }}
    className={cn(
      "h-9 shrink-0 flex-row items-center gap-1.5 rounded-md px-3",
      pillClass(variant, selected),
    )}
    style={{ borderCurve: "continuous" }}
  >
    {leading}
    <Text
      numberOfLines={1}
      className={cn(
        "min-w-0 shrink font-medium text-[13px] leading-5",
        labelClass(variant, selected),
      )}
    >
      {label}
    </Text>
    {trailing === undefined ? null : (
      <Text className="font-normal text-muted-foreground text-xs tabular-nums">{trailing}</Text>
    )}
  </Pressable>
);
