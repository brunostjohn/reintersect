import { Text } from "@reintersect/ui-react-native";
import { ChevronDown } from "lucide-react-native";
import { Pressable, StyleSheet, View } from "react-native";
import Animated, { useAnimatedStyle, useReducedMotion, withTiming } from "react-native-reanimated";
import { Icon } from "@/components/native/Icon";
import { haptics } from "@/lib/haptics";

const CHEVRON_TURN_MS = 150;
const HEADER_HEIGHT = 32;
const HEADER_GAP_ABOVE = 24;
const HEADER_GAP_BELOW = 4;

const headerBox = { height: HEADER_HEIGHT, marginBottom: HEADER_GAP_BELOW };

const styles = StyleSheet.create({
  first: headerBox,
  later: { ...headerBox, marginTop: HEADER_GAP_ABOVE },
});

export const allListSectionHeaderSize = (first: boolean) =>
  HEADER_HEIGHT + HEADER_GAP_BELOW + (first ? 0 : HEADER_GAP_ABOVE);

export interface SectionToggle {
  readonly label: string;
  readonly expanded: boolean;
  readonly onPress: () => void;
}

export interface AllListSectionHeaderProps {
  label: string;
  count: string | null;
  first: boolean;
  toggle?: SectionToggle;
  testID?: string;
}

const ToggleChevron = ({ expanded }: { expanded: boolean }) => {
  const reduceMotion = useReducedMotion();
  const rotate = expanded ? "0deg" : "-90deg";
  const turn = useAnimatedStyle(() => ({
    transform: [
      { rotate: reduceMotion ? rotate : withTiming(rotate, { duration: CHEVRON_TURN_MS }) },
    ],
  }));

  return (
    <Animated.View style={turn}>
      <Icon icon={ChevronDown} size={14} tone="secondary" />
    </Animated.View>
  );
};

export const AllListSectionHeader = ({
  label,
  count,
  first,
  toggle,
  testID,
}: AllListSectionHeaderProps) => (
  <View
    testID={testID}
    className="flex-row items-center gap-2"
    style={first ? styles.first : styles.later}
  >
    <Text
      accessibilityRole="header"
      className="font-semibold text-muted-foreground text-xs uppercase"
    >
      {label}
    </Text>
    {count === null ? null : (
      <Text className="text-muted-foreground text-xs tabular-nums">{count}</Text>
    )}
    {toggle ? (
      <Pressable
        accessibilityRole="button"
        accessibilityState={{ expanded: toggle.expanded }}
        hitSlop={8}
        onPress={() => {
          haptics.select();
          toggle.onPress();
        }}
        className="-mr-2 ml-auto h-7 flex-row items-center gap-1 rounded-md px-2 active:bg-muted/50"
      >
        <Text className="text-[13px] text-muted-foreground">{toggle.label}</Text>
        <ToggleChevron expanded={toggle.expanded} />
      </Pressable>
    ) : null}
  </View>
);
