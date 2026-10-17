import type { LucideIcon } from "lucide-react-native";
import type { IconTone } from "@/components/native/Icon";
import Animated, {
  Easing,
  useAnimatedStyle,
  useReducedMotion,
  withTiming,
} from "react-native-reanimated";
import { Icon } from "@/components/native/Icon";

const TURN_MS = 200;
const TURN_EASE = Easing.out(Easing.cubic);

export interface ToggleChevronProps {
  open: boolean;
  icon: LucideIcon;
  size: number;
  tone: IconTone;
  openTurn: string;
}

export const ToggleChevron = ({ open, icon, size, tone, openTurn }: ToggleChevronProps) => {
  const reduceMotion = useReducedMotion();
  const turn = open ? openTurn : "0deg";
  const style = useAnimatedStyle(() => ({
    transform: [
      {
        rotate: reduceMotion ? turn : withTiming(turn, { duration: TURN_MS, easing: TURN_EASE }),
      },
    ],
  }));

  return (
    <Animated.View style={style} className="h-5 justify-center">
      <Icon icon={icon} size={size} tone={tone} />
    </Animated.View>
  );
};
