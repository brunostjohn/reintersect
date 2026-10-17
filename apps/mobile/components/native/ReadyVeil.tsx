import { StyleSheet } from "react-native";
import Animated, { useReducedMotion } from "react-native-reanimated";
import { presenceFadeOut } from "@/components/native/presenceMotion";

export interface ReadyVeilProps {
  readonly ready: boolean;
}

export const ReadyVeil = ({ ready }: ReadyVeilProps) => {
  const reduceMotion = useReducedMotion();

  if (ready) return null;

  return (
    <Animated.View
      pointerEvents="none"
      exiting={presenceFadeOut(reduceMotion)}
      className="bg-background"
      style={StyleSheet.absoluteFill}
    />
  );
};
