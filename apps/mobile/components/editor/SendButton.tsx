import type { LucideIcon } from "lucide-react-native";
import type { PressableProps } from "react-native";
import { BRAND, BRAND_DARK } from "@reintersect/ui-react-native/theme";
import { ArrowUp } from "lucide-react-native";
import { useColorScheme } from "nativewind";
import { useEffect, useState } from "react";
import { Platform, Pressable, StyleSheet, View } from "react-native";
import Animated, {
  Easing,
  interpolateColor,
  ReduceMotion,
  useAnimatedProps,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withTiming,
} from "react-native-reanimated";
import {
  PRESENCE_FAST_MS,
  presenceFadeIn,
  presenceFadeOut,
} from "@/components/native/presenceMotion";
import { useResolvedScheme, useTheme } from "@/hooks/useTheme";
import { loadOptionalModule } from "@/lib/optionalNativeModule";

type GlassModule = typeof import("expo-glass-effect");

const LiquidGlassView =
  Platform.OS === "ios"
    ? loadOptionalModule("ExpoGlassEffect", () => {
        const glass = require("expo-glass-effect") as GlassModule;
        return glass.isLiquidGlassAvailable() ? glass.GlassView : null;
      })
    : null;

const TintedGlassView = LiquidGlassView ? Animated.createAnimatedComponent(LiquidGlassView) : null;

export const SEND_BUTTON_SIZE = 32;

const READY_TRANSITION = {
  duration: 180,
  easing: Easing.bezier(0.25, 0.1, 0.25, 1),
  reduceMotion: ReduceMotion.Never,
} as const;

const styles = StyleSheet.create({
  control: { height: SEND_BUTTON_SIZE, width: SEND_BUTTON_SIZE },
  glass: { borderRadius: SEND_BUTTON_SIZE / 2 },
  fallback: { borderRadius: SEND_BUTTON_SIZE / 2, overflow: "hidden" },
});

export interface SendButtonProps {
  readonly testID: string;
  readonly label: string;
  readonly disabled: boolean;
  readonly onPress: () => void;
  readonly icon?: LucideIcon;
  readonly iconSize?: number;
  readonly filledIcon?: boolean;
  readonly busy?: boolean;
  readonly accessibilityActions?: PressableProps["accessibilityActions"];
  readonly onAccessibilityAction?: PressableProps["onAccessibilityAction"];
}

export const SendButton = ({
  testID,
  label,
  disabled,
  onPress,
  icon: Glyph = ArrowUp,
  iconSize = 18,
  filledIcon = false,
  busy = false,
  accessibilityActions,
  onAccessibilityAction,
}: SendButtonProps) => {
  const theme = useTheme();
  const reduceMotion = useReducedMotion();
  const glyphKey = `${Glyph.displayName}:${iconSize}:${filledIcon}`;
  const [mountedGlyphKey] = useState(glyphKey);
  const [glyphChanged, setGlyphChanged] = useState(false);
  const scheme = useResolvedScheme();
  const { colorScheme } = useColorScheme();
  const brand = scheme === "dark" ? BRAND_DARK : BRAND;
  const ready = useSharedValue(disabled ? 0 : 1);
  const readyStyle = useAnimatedStyle(() => ({ opacity: ready.get() }));
  const idleStyle = useAnimatedStyle(() => ({ opacity: 1 - ready.get() }));
  const tintProps = useAnimatedProps(() => ({
    tintColor: interpolateColor(ready.get(), [0, 1], [`${brand}00`, brand]),
  }));

  if (!glyphChanged && glyphKey !== mountedGlyphKey) setGlyphChanged(true);

  useEffect(() => {
    ready.set(withTiming(disabled ? 0 : 1, READY_TRANSITION));
  }, [disabled, ready]);

  const glyph = (color: string) => (
    <Animated.View
      key={glyphKey}
      className="absolute inset-0 items-center justify-center"
      entering={glyphChanged ? presenceFadeIn(reduceMotion, PRESENCE_FAST_MS) : undefined}
      exiting={presenceFadeOut(reduceMotion)}
    >
      <Glyph size={iconSize} color={color} strokeWidth={2.25} fill={filledIcon ? color : "none"} />
    </Animated.View>
  );

  const control = (className: string) => (
    <Pressable
      testID={testID}
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ busy, disabled }}
      accessibilityActions={accessibilityActions}
      onAccessibilityAction={onAccessibilityAction}
      disabled={disabled}
      hitSlop={6}
      onPress={onPress}
      className={className}
      style={styles.control}
    >
      <Animated.View className="absolute inset-0" style={idleStyle}>
        {glyph(theme.tertiary)}
      </Animated.View>
      <Animated.View className="absolute inset-0" style={readyStyle}>
        {glyph("#FFFFFF")}
      </Animated.View>
    </Pressable>
  );

  if (TintedGlassView) {
    return (
      <TintedGlassView
        animatedProps={tintProps}
        style={styles.glass}
        glassEffectStyle="regular"
        colorScheme={colorScheme ?? "auto"}
        isInteractive
        pointerEvents={disabled ? "none" : "auto"}
      >
        {control("items-center justify-center")}
      </TintedGlassView>
    );
  }

  return (
    <View className="bg-muted" style={styles.fallback}>
      <Animated.View
        pointerEvents="none"
        style={[StyleSheet.absoluteFill, { backgroundColor: brand }, readyStyle]}
      />
      {control("items-center justify-center active:opacity-70")}
    </View>
  );
};
