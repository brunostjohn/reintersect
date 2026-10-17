import type { SearchMorphView } from "@/components/tabBar/types";
import { m } from "@reintersect/copy/messages";
import { Search } from "lucide-react-native";
import { Pressable, StyleSheet } from "react-native";
import Animated, {
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withSpring,
} from "react-native-reanimated";
import { Icon } from "@/components/native/Icon";
import { MorphGlass } from "@/components/tabBar/MorphGlass";
import { useTheme } from "@/hooks/useTheme";
import { TAB_BAR_HEIGHT, TAB_BAR_RADIUS } from "@/lib/tabBar/geometry";

const PRESS_SCALE = 1.06;
const PRESS_SPRING = { damping: 20, stiffness: 420, mass: 1 };
const SEARCH_GLYPH_SIZE = 22;

const styles = StyleSheet.create({
  frame: { height: TAB_BAR_HEIGHT, width: TAB_BAR_HEIGHT },
});

export interface TabBarSearchButtonProps {
  readonly selected: boolean;
  readonly morph: SearchMorphView;
  readonly onPress: () => void;
}

export const TabBarSearchButton = ({ selected, morph, onPress }: TabBarSearchButtonProps) => {
  const theme = useTheme();
  const reduceMotion = useReducedMotion();
  const scale = useSharedValue(1);
  const { content } = morph;
  const frameStyle = useAnimatedStyle(() => ({ transform: [{ scale: scale.value }] }));
  const glyphStyle = useAnimatedStyle(() => ({ opacity: content.value }));

  const pressTo = (value: number) => {
    if (!reduceMotion) scale.set(withSpring(value, PRESS_SPRING));
  };

  return (
    <Animated.View style={[styles.frame, frameStyle]}>
      <Pressable
        testID="tab-search"
        accessibilityRole="tab"
        accessibilityLabel={m.common_actions_search()}
        accessibilityState={{ selected }}
        onPressIn={() => pressTo(PRESS_SCALE)}
        onPressOut={() => pressTo(1)}
        onPress={() => {
          scale.set(1);
          onPress();
        }}
        style={StyleSheet.absoluteFill}
      >
        <MorphGlass
          radius={TAB_BAR_RADIUS}
          materialized={morph.materialized}
          parked={morph.parked}
          dissolving={morph.dissolving}
          style={StyleSheet.absoluteFill}
          className="flex-1 items-center justify-center"
        >
          <Animated.View style={glyphStyle}>
            <Icon icon={Search} size={SEARCH_GLYPH_SIZE} color={theme.foreground} />
          </Animated.View>
        </MorphGlass>
      </Pressable>
    </Animated.View>
  );
};
