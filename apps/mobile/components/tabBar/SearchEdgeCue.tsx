import { StyleSheet, useWindowDimensions, View } from "react-native";
import Animated, { Easing, FadeIn } from "react-native-reanimated";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { GLASS_LIGHT_EDGE } from "@/components/tabBar/MorphGlass";
import { SEARCH_EDGE_IN_MS, searchGlassShapes } from "@/components/tabBar/searchMorphFrames";
import { useResolvedScheme } from "@/hooks/useTheme";

const EDGE_IN = FadeIn.duration(SEARCH_EDGE_IN_MS).easing(Easing.linear);
const EDGE_STRENGTH = 0.55;

const styles = StyleSheet.create({
  edge: { ...GLASS_LIGHT_EDGE, position: "absolute" },
  layer: { ...StyleSheet.absoluteFill, opacity: EDGE_STRENGTH },
});

export const SearchEdgeCue = () => {
  const scheme = useResolvedScheme();
  const { width, height } = useWindowDimensions();
  const { bottom: safeBottom } = useSafeAreaInsets();
  const shapes = searchGlassShapes({
    stage: "bar",
    windowWidth: width,
    windowHeight: height,
    safeBottom,
  });

  if (scheme !== "light") return null;

  return (
    <View pointerEvents="none" style={styles.layer}>
      {shapes.map((shape) => (
        <Animated.View
          key={shape.id}
          entering={EDGE_IN}
          style={[
            styles.edge,
            {
              borderRadius: shape.height / 2,
              height: shape.height,
              left: shape.x,
              top: shape.y,
              width: shape.width,
            },
          ]}
        />
      ))}
    </View>
  );
};
