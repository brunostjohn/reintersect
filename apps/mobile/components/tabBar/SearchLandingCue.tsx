import { StyleSheet } from "react-native";
import Animated, { FadeIn } from "react-native-reanimated";
import { scheduleOnRN } from "react-native-worklets";

const CUE_MS = 1;

const styles = StyleSheet.create({
  cue: { height: 1, left: 0, position: "absolute", top: 0, width: 1 },
});

export interface SearchLandingCueProps {
  readonly onShown: () => void;
}

export const SearchLandingCue = ({ onShown }: SearchLandingCueProps) => {
  const entering = FadeIn.duration(CUE_MS).withCallback(() => {
    "worklet";
    scheduleOnRN(onShown);
  });

  return <Animated.View entering={entering} pointerEvents="none" style={styles.cue} />;
};
