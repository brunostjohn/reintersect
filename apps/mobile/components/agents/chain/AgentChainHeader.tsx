import { Text } from "@reintersect/ui-react-native";
import { ChevronDown } from "lucide-react-native";
import { useEffect } from "react";
import { Pressable, View } from "react-native";
import Animated, {
  Easing,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withRepeat,
  withSequence,
  withTiming,
} from "react-native-reanimated";
import { ToggleChevron } from "@/components/agents/chain/ToggleChevron";
import { haptics } from "@/lib/haptics";

const PULSE_MS = 900;
const PULSE_LOW = 0.5;
const PULSE_EASE = Easing.inOut(Easing.quad);
const HIT_SLOP = { top: 6, bottom: 6 };

const usePulse = (pulsing: boolean) => {
  const reduceMotion = useReducedMotion();
  const opacity = useSharedValue(1);

  useEffect(() => {
    if (!pulsing || reduceMotion) {
      opacity.set(withTiming(1, { duration: PULSE_MS / 3 }));
      return;
    }

    opacity.set(
      withRepeat(
        withSequence(
          withTiming(PULSE_LOW, { duration: PULSE_MS, easing: PULSE_EASE }),
          withTiming(1, { duration: PULSE_MS, easing: PULSE_EASE }),
        ),
        -1,
      ),
    );
  }, [opacity, pulsing, reduceMotion]);

  return useAnimatedStyle(() => ({ opacity: opacity.get() }));
};

export interface AgentChainHeaderProps {
  label: string;
  pulsing: boolean;
  expandable: boolean;
  open: boolean;
  busy: boolean;
  onToggle: () => void;
}

export const AgentChainHeader = ({
  label,
  pulsing,
  expandable,
  open,
  busy,
  onToggle,
}: AgentChainHeaderProps) => {
  const pulse = usePulse(pulsing);
  const text = (
    <Animated.View style={pulse} className="min-w-0 shrink">
      <Text className="text-muted-foreground text-subhead tabular-nums">{label}</Text>
    </Animated.View>
  );

  if (!expandable) return <View className="min-h-8 flex-row items-center py-1.5">{text}</View>;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ expanded: open, busy }}
      hitSlop={HIT_SLOP}
      onPress={() => {
        haptics.select();
        onToggle();
      }}
      className="min-h-8 flex-row items-start gap-1.5 self-start py-1.5 active:opacity-60"
    >
      {text}
      <ToggleChevron open={open} icon={ChevronDown} size={16} tone="secondary" openTurn="180deg" />
    </Pressable>
  );
};
