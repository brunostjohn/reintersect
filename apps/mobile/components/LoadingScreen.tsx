import { m } from "@reintersect/copy/messages";
import { cn, Text } from "@reintersect/ui-react-native";
import { useEffect, useState } from "react";
import { View } from "react-native";
import Animated, {
  Easing,
  FadeInDown,
  FadeOutUp,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withRepeat,
  withSequence,
  withTiming,
} from "react-native-reanimated";
import { Logo } from "@/components/icons";

const PHRASES = [
  m.auth_loading_phrase_1(),
  m.auth_loading_phrase_2(),
  m.auth_loading_phrase_3(),
  m.auth_loading_phrase_4(),
  m.auth_loading_phrase_5(),
  m.auth_loading_phrase_6(),
  m.auth_loading_phrase_7(),
  m.auth_loading_phrase_8(),
  m.auth_loading_phrase_9(),
  m.auth_loading_phrase_10(),
  m.auth_loading_phrase_11(),
  m.auth_loading_phrase_12(),
  m.auth_loading_phrase_13(),
  m.auth_loading_phrase_14(),
  m.auth_loading_phrase_15(),
  m.auth_loading_phrase_16(),
  m.auth_loading_phrase_17(),
  m.auth_loading_phrase_18(),
];

const PHRASE_INTERVAL_MS = 3000;
const APPEAR_DELAY_MS = 500;
const SHIMMER_DURATION_MS = 1000;

export interface LoadingScreenProps {
  className?: string;
}

export const LoadingScreen = ({ className }: LoadingScreenProps) => {
  const [visible, setVisible] = useState(false);
  const [phraseIndex, setPhraseIndex] = useState(() => Math.floor(Math.random() * PHRASES.length));
  const reduceMotion = useReducedMotion();
  const shimmer = useSharedValue(1);

  useEffect(() => {
    const showTimeout = setTimeout(() => setVisible(true), APPEAR_DELAY_MS);
    const interval = setInterval(
      () => setPhraseIndex((index) => (index + 1) % PHRASES.length),
      PHRASE_INTERVAL_MS,
    );

    return () => {
      clearTimeout(showTimeout);
      clearInterval(interval);
    };
  }, []);

  useEffect(() => {
    if (reduceMotion) {
      shimmer.set(1);
      return;
    }

    shimmer.set(
      withRepeat(
        withSequence(
          withTiming(0.55, { duration: SHIMMER_DURATION_MS, easing: Easing.inOut(Easing.quad) }),
          withTiming(1, { duration: SHIMMER_DURATION_MS, easing: Easing.inOut(Easing.quad) }),
        ),
        -1,
      ),
    );
  }, [reduceMotion, shimmer]);

  const shimmerStyle = useAnimatedStyle(() => ({ opacity: shimmer.get() }));

  const phrase = PHRASES[phraseIndex] ?? "";

  return (
    <View className={cn("flex-1 items-center justify-center bg-background", className)}>
      {visible ? (
        <Animated.View entering={FadeInDown.duration(200)} className="items-center gap-5">
          <Logo width={37} height={40} />
          <View className="min-h-6 items-center justify-center">
            <Animated.View
              key={phrase}
              entering={FadeInDown.duration(150)}
              exiting={FadeOutUp.duration(150)}
              style={shimmerStyle}
            >
              <Text className="text-center font-medium text-subhead">{phrase}</Text>
            </Animated.View>
          </View>
        </Animated.View>
      ) : null}
    </View>
  );
};
