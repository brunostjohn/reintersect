import type { LucideIcon } from "lucide-react-native";
import { cn } from "@reintersect/ui-react-native";
import { BRAND, BRAND_DARK } from "@reintersect/ui-react-native/theme";
import { ArrowUp } from "lucide-react-native";
import { useColorScheme } from "nativewind";
import { Platform, Pressable, StyleSheet, View } from "react-native";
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

export const SEND_BUTTON_SIZE = 32;

const styles = StyleSheet.create({
  control: { height: SEND_BUTTON_SIZE, width: SEND_BUTTON_SIZE },
  shape: { borderRadius: SEND_BUTTON_SIZE / 2, overflow: "hidden" },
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
}: SendButtonProps) => {
  const theme = useTheme();
  const scheme = useResolvedScheme();
  const { colorScheme } = useColorScheme();
  const brand = scheme === "dark" ? BRAND_DARK : BRAND;
  const glyphColor = disabled ? theme.tertiary : "#FFFFFF";

  const control = (
    <Pressable
      testID={testID}
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ busy, disabled }}
      disabled={disabled}
      hitSlop={6}
      onPress={onPress}
      className="items-center justify-center active:opacity-70"
      style={styles.control}
    >
      <Glyph
        size={iconSize}
        color={glyphColor}
        strokeWidth={2.25}
        fill={filledIcon ? glyphColor : "none"}
      />
    </Pressable>
  );

  if (LiquidGlassView) {
    return (
      <LiquidGlassView
        key={disabled ? "idle" : "ready"}
        style={styles.shape}
        glassEffectStyle="regular"
        colorScheme={colorScheme ?? "auto"}
        tintColor={disabled ? undefined : brand}
        isInteractive={!disabled}
      >
        {control}
      </LiquidGlassView>
    );
  }

  return (
    <View className={cn(disabled ? "bg-muted" : "bg-brand-600")} style={styles.shape}>
      {control}
    </View>
  );
};
