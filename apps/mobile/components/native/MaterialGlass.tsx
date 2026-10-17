import type { ReactNode } from "react";
import type { StyleProp, ViewStyle } from "react-native";
import type { SharedValue } from "react-native-reanimated";
import { useColorScheme } from "nativewind";
import { Platform, StyleSheet, View } from "react-native";
import Animated, { useAnimatedStyle } from "react-native-reanimated";
import { GlassSurface } from "@/components/GlassButton";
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

const LIGHT_EDGE = "0 0 0 0.5px rgba(9, 9, 11, 0.1), 0 4px 16px rgba(9, 9, 11, 0.08)";

const GLASS_FILL = { flexShrink: 1 } as const;

export interface MaterialGlassProps {
  readonly materialized: boolean;
  readonly progress: SharedValue<number>;
  readonly radius: number;
  readonly style?: StyleProp<ViewStyle>;
  readonly children: ReactNode;
}

export const MaterialGlass = ({
  materialized,
  progress,
  radius,
  style,
  children,
}: MaterialGlassProps) => {
  const { colorScheme } = useColorScheme();
  const scheme = useResolvedScheme();
  const shownStyle = useAnimatedStyle(() => ({ opacity: progress.get() }));

  if (LiquidGlassView === null) {
    return (
      <Animated.View style={[style, shownStyle]}>
        <GlassSurface radius={radius} className="shrink" style={GLASS_FILL}>
          {children}
        </GlassSurface>
      </Animated.View>
    );
  }

  return (
    <View style={[{ borderRadius: radius }, style]}>
      {scheme === "light" ? (
        <Animated.View
          pointerEvents="none"
          style={[
            StyleSheet.absoluteFill,
            { borderRadius: radius, boxShadow: LIGHT_EDGE },
            shownStyle,
          ]}
        />
      ) : null}
      <LiquidGlassView
        style={[{ borderRadius: radius, overflow: "hidden" }, GLASS_FILL]}
        glassEffectStyle={{ style: materialized ? "regular" : "none", animate: true }}
        colorScheme={colorScheme ?? "auto"}
      >
        {children}
      </LiquidGlassView>
    </View>
  );
};
