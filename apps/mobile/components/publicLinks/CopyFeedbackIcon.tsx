import type { LucideIcon } from "lucide-react-native";
import type { IconTone } from "@/components/native/Icon";
import { Check, Copy } from "lucide-react-native";
import { View } from "react-native";
import Animated, { useAnimatedStyle, withTiming } from "react-native-reanimated";
import { Icon } from "@/components/native/Icon";
import { useStatusColor } from "@/hooks/useStatusColor";

const FADE_MS = 150;
const HIDDEN_SCALE = 0.8;

export interface CopyFeedbackIconProps {
  copied: boolean;
  idle?: LucideIcon;
  size?: number;
  tone?: IconTone;
}

export const CopyFeedbackIcon = ({
  copied,
  idle = Copy,
  size = 16,
  tone = "label",
}: CopyFeedbackIconProps) => {
  const success = useStatusColor("success");
  const idleStyle = useAnimatedStyle(() => ({
    opacity: withTiming(copied ? 0 : 1, { duration: FADE_MS }),
    transform: [{ scale: withTiming(copied ? HIDDEN_SCALE : 1, { duration: FADE_MS }) }],
  }));
  const copiedStyle = useAnimatedStyle(() => ({
    opacity: withTiming(copied ? 1 : 0, { duration: FADE_MS }),
    transform: [{ scale: withTiming(copied ? 1 : HIDDEN_SCALE, { duration: FADE_MS }) }],
  }));

  return (
    <View pointerEvents="none" style={{ height: size, width: size }}>
      <Animated.View className="absolute inset-0" style={idleStyle}>
        <Icon icon={idle} size={size} tone={tone} />
      </Animated.View>
      <Animated.View testID="copyFeedbackCheck" className="absolute inset-0" style={copiedStyle}>
        <Icon icon={Check} size={size} color={success} />
      </Animated.View>
    </View>
  );
};
