import type { ReactNode } from "react";
import type { StyleProp, ViewStyle } from "react-native";
import { cn } from "@reintersect/ui-react-native";
import { useColorScheme } from "nativewind";
import { Platform, StyleSheet, View } from "react-native";
import { useResolvedScheme } from "@/hooks/useTheme";
import { loadOptionalModule } from "@/lib/optionalNativeModule";

type GlassModule = typeof import("expo-glass-effect");
type BlurModule = typeof import("expo-blur");

const LiquidGlassView =
  Platform.OS === "ios"
    ? loadOptionalModule("ExpoGlassEffect", () => {
        const glass = require("expo-glass-effect") as GlassModule;
        return glass.isLiquidGlassAvailable() ? glass.GlassView : null;
      })
    : null;

const FallbackBlurView =
  Platform.OS === "ios" && !LiquidGlassView
    ? loadOptionalModule("ExpoBlur", () => (require("expo-blur") as BlurModule).BlurView)
    : null;

const BLUR_INTENSITY = 40;

const styles = StyleSheet.create({
  surfaceHairline: { borderWidth: StyleSheet.hairlineWidth },
  lightEdge: {
    boxShadow: "0 0 0 0.5px rgba(9, 9, 11, 0.1), 0 4px 16px rgba(9, 9, 11, 0.08)",
  },
  fill: { flexGrow: 1, flexShrink: 1 },
});

export interface GlassSurfaceProps {
  children: ReactNode;
  radius?: number;
  clipChildren?: boolean;
  className?: string;
  style?: StyleProp<ViewStyle>;
  testID?: string;
}

interface GlassMaterialProps {
  children: ReactNode;
  radius: number;
  clipChildren: boolean;
  className?: string;
}

const GlassMaterial = ({ children, radius, clipChildren, className }: GlassMaterialProps) => {
  const { colorScheme } = useColorScheme();
  const scheme = useResolvedScheme();
  const shape = { borderRadius: radius, overflow: "hidden" } as const;

  if (LiquidGlassView) {
    return (
      <LiquidGlassView
        style={[clipChildren ? shape : { borderRadius: radius }, styles.fill]}
        glassEffectStyle="regular"
        colorScheme={colorScheme ?? "auto"}
      >
        <View className={className}>{children}</View>
      </LiquidGlassView>
    );
  }

  if (FallbackBlurView) {
    return (
      <View className="border-border/60" style={[shape, styles.fill, styles.surfaceHairline]}>
        <FallbackBlurView
          intensity={BLUR_INTENSITY}
          tint={scheme}
          style={StyleSheet.absoluteFill}
          pointerEvents="none"
        />
        <View className={className}>{children}</View>
      </View>
    );
  }

  return (
    <View
      className={cn("border-border/60 bg-card/85", className)}
      style={[shape, styles.fill, styles.surfaceHairline]}
    >
      {children}
    </View>
  );
};

export const GlassSurface = ({
  children,
  radius = 24,
  clipChildren = true,
  className,
  style,
  testID,
}: GlassSurfaceProps) => {
  const scheme = useResolvedScheme();

  return (
    <View
      testID={testID}
      style={[{ borderRadius: radius }, scheme === "light" && styles.lightEdge, style]}
    >
      <GlassMaterial radius={radius} clipChildren={clipChildren} className={className}>
        {children}
      </GlassMaterial>
    </View>
  );
};
