import type { EmojiDrop } from "./useEmojiDrops";
import { useEffect } from "react";
import { View } from "react-native";
import Animated, {
  Easing,
  useAnimatedStyle,
  useSharedValue,
  withTiming,
} from "react-native-reanimated";
import { MomentEmoji } from "./MomentEmoji";

const DROP_DURATION_MS = 240;
const DROP_GRACE_MS = 60;
const DROP_END_SCALE = 0.6;
const DROP_EMOJI_SIZE = 20;
const DROP_BOX = 44;
const DROP_EASING = Easing.bezier(0.34, 1.45, 0.64, 1);

interface DropGlyphProps {
  drop: EmojiDrop;
  onDone: (key: string) => void;
}

const DropGlyph = ({ drop, onDone }: DropGlyphProps) => {
  const progress = useSharedValue(0);
  const { key } = drop;

  useEffect(() => {
    const timer = setTimeout(() => onDone(key), DROP_DURATION_MS + DROP_GRACE_MS);

    progress.value = withTiming(1, { duration: DROP_DURATION_MS, easing: DROP_EASING });

    return () => clearTimeout(timer);
  }, [key, onDone, progress]);

  const style = useAnimatedStyle(() => ({
    opacity: 1 - progress.value,
    transform: [
      { translateX: drop.dx * progress.value },
      { translateY: drop.dy * progress.value },
      { scale: 1 - (1 - DROP_END_SCALE) * progress.value },
    ],
  }));

  return (
    <Animated.View
      className="absolute items-center justify-center"
      style={[
        {
          height: DROP_BOX,
          left: drop.fromX - DROP_BOX / 2,
          top: drop.fromY - DROP_BOX / 2,
          width: DROP_BOX,
        },
        style,
      ]}
    >
      <MomentEmoji emoji={drop.emoji} size={DROP_EMOJI_SIZE} />
    </Animated.View>
  );
};

export interface TrayEmojiDropsProps {
  drops: ReadonlyArray<EmojiDrop>;
  onDone: (key: string) => void;
}

export const TrayEmojiDrops = ({ drops, onDone }: TrayEmojiDropsProps) =>
  drops.length === 0 ? null : (
    <View
      pointerEvents="none"
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
      className="absolute inset-0"
    >
      {drops.map((drop) => (
        <DropGlyph key={drop.key} drop={drop} onDone={onDone} />
      ))}
    </View>
  );
