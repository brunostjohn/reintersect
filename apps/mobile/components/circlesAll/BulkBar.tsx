import type { LucideIcon } from "lucide-react-native";
import type { ReactNode } from "react";
import { cn, Text } from "@reintersect/ui-react-native";
import { Pressable, View } from "react-native";
import Animated, { useReducedMotion } from "react-native-reanimated";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { GlassSurface } from "@/components/GlassButton";
import { Icon } from "@/components/native/Icon";
import { presenceSlideIn, presenceSlideOut } from "@/components/native/presenceMotion";

const BAR_GAP = 16;
const BAR_RADIUS = 12;
const BAR_TRAVEL = 64;

export const BULK_BAR_CLEARANCE = 96;

export interface BulkBarProps {
  label: string;
  selectedLabel: string;
  children: ReactNode;
  testID?: string;
}

export const BulkBar = ({ label, selectedLabel, children, testID }: BulkBarProps) => {
  const { bottom } = useSafeAreaInsets();
  const reduceMotion = useReducedMotion();
  const offset = Math.max(bottom, BAR_GAP);

  return (
    <Animated.View
      testID={testID}
      accessibilityRole="toolbar"
      accessibilityLabel={label}
      pointerEvents="box-none"
      className="absolute inset-x-4"
      style={{ bottom: offset }}
      entering={presenceSlideIn(reduceMotion, offset + BAR_TRAVEL)}
      exiting={presenceSlideOut(reduceMotion, offset + BAR_TRAVEL)}
    >
      <GlassSurface
        radius={BAR_RADIUS}
        className="flex-row items-center justify-between gap-1 p-1.5"
      >
        <Text
          accessibilityLiveRegion="polite"
          numberOfLines={1}
          className="shrink px-1.5 text-[13px] text-muted-foreground tabular-nums"
        >
          {selectedLabel}
        </Text>
        {children}
      </GlassSurface>
    </Animated.View>
  );
};

export interface BulkBarButtonProps {
  icon: LucideIcon;
  label: string;
  onPress?: () => void;
  disabled?: boolean;
  destructive?: boolean;
  testID?: string;
}

export const BulkBarButton = ({
  icon,
  label,
  onPress,
  disabled = false,
  destructive = false,
  testID,
}: BulkBarButtonProps) => {
  const className = cn(
    "h-8 shrink-0 flex-row items-center gap-1.5 rounded-md px-2",
    disabled && "opacity-40",
  );
  const content = (
    <>
      <Icon icon={icon} size={16} tone={destructive ? "destructive" : "label"} />
      <Text
        numberOfLines={1}
        className={cn("font-medium text-sm", destructive ? "text-destructive" : "text-foreground")}
      >
        {label}
      </Text>
    </>
  );

  if (onPress === undefined) {
    return (
      <View
        testID={testID}
        accessibilityRole="button"
        accessibilityLabel={label}
        accessibilityState={{ disabled }}
        className={className}
      >
        {content}
      </View>
    );
  }

  return (
    <Pressable
      testID={testID}
      accessibilityRole="button"
      accessibilityState={{ disabled }}
      disabled={disabled}
      onPress={onPress}
      className={cn(className, "active:bg-muted/50")}
    >
      {content}
    </Pressable>
  );
};
