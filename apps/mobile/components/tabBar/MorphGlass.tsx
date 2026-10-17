import type { ReactNode } from "react";
import type { StyleProp, ViewStyle } from "react-native";
import { useColorScheme } from "nativewind";
import { useEffect } from "react";
import { Platform, StyleSheet, View } from "react-native";
import Animated, {
  ReduceMotion,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withTiming,
} from "react-native-reanimated";
import { GlassSurface } from "@/components/GlassButton";
import { BAR_GLASS_DISSOLVE_MS } from "@/components/tabBar/barMotion";
import { SEARCH_BAR_FADE_MS, SEARCH_FADE_MS } from "@/components/tabBar/searchMorphFrames";
import { useResolvedScheme } from "@/hooks/useTheme";
import { loadOptionalModule } from "@/lib/optionalNativeModule";

type GlassModule = typeof import("expo-glass-effect");

const LiquidGlassView =
  Platform.OS === "ios"
    ? loadOptionalModule("ExpoGlassEffect", () => {
        const glass = require("expo-glass-effect") as GlassModule;
        return glass.isLiquidGlassAvailable() ? glass.GlassView : null;
      })
    : null;

export const GLASS_LIGHT_EDGE = {
  boxShadow: "0 0 0 0.5px rgba(9, 9, 11, 0.1), 0 4px 16px rgba(9, 9, 11, 0.08)",
} as const;

const styles = StyleSheet.create({
  fill: { flexGrow: 1, flexShrink: 1 },
  lightEdge: GLASS_LIGHT_EDGE,
  parked: { opacity: 0 },
});

export interface MorphGlassProps {
  readonly children: ReactNode;
  readonly radius: number;
  readonly materialized: boolean;
  readonly parked: boolean;
  readonly dissolving: boolean;
  readonly className?: string;
  readonly style?: StyleProp<ViewStyle>;
}

export const MorphGlass = ({
  children,
  radius,
  materialized,
  parked,
  dissolving,
  className,
  style,
}: MorphGlassProps) => {
  const { colorScheme } = useColorScheme();
  const scheme = useResolvedScheme();
  const reduceMotion = useReducedMotion();
  const edge = useSharedValue(Number(materialized));
  const edgeStyle = useAnimatedStyle(() => ({ opacity: edge.value }));
  const shown = materialized && !parked && !dissolving;

  useEffect(() => {
    if (dissolving) {
      edge.set(
        withTiming(0, { duration: BAR_GLASS_DISSOLVE_MS, reduceMotion: ReduceMotion.Never }),
      );
      return;
    }
    if (materialized && !reduceMotion) {
      edge.set(1);
      return;
    }
    edge.set(
      withTiming(Number(materialized), {
        duration: reduceMotion ? SEARCH_FADE_MS : SEARCH_BAR_FADE_MS,
      }),
    );
  }, [materialized, reduceMotion, edge, dissolving]);

  if (!LiquidGlassView) {
    return (
      <GlassSurface
        radius={radius}
        className={className}
        style={[style, (parked || dissolving) && styles.parked]}
      >
        {children}
      </GlassSurface>
    );
  }

  return (
    <View style={[{ borderRadius: radius }, style]}>
      {scheme === "light" && !parked ? (
        <Animated.View
          pointerEvents="none"
          style={[StyleSheet.absoluteFill, { borderRadius: radius }, styles.lightEdge, edgeStyle]}
        />
      ) : null}
      <LiquidGlassView
        style={[{ borderRadius: radius, overflow: "hidden" }, styles.fill]}
        glassEffectStyle={{
          style: shown ? "regular" : "none",
          animate: dissolving || reduceMotion,
          animationDuration: (dissolving ? BAR_GLASS_DISSOLVE_MS : SEARCH_FADE_MS) / 1000,
        }}
        colorScheme={colorScheme ?? "auto"}
      >
        <View className={className} style={parked && styles.parked}>
          {children}
        </View>
      </LiquidGlassView>
    </View>
  );
};
