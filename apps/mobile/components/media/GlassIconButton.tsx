import type { ReactNode } from "react";
import type { NativeIconName } from "@/lib/nativeIcons.generated";
import { useColorScheme } from "nativewind";
import { Image, Platform, Pressable, StyleSheet, View } from "react-native";
import { useResolvedScheme, useTheme } from "@/hooks/useTheme";
import { NATIVE_ICONS } from "@/lib/nativeIcons.generated";
import { loadOptionalModule } from "@/lib/optionalNativeModule";

type GlassModule = typeof import("expo-glass-effect");

const LiquidGlassView =
  Platform.OS === "ios"
    ? loadOptionalModule("ExpoGlassEffect", () => {
        const glass = require("expo-glass-effect") as GlassModule;
        return glass.isLiquidGlassAvailable() ? glass.GlassView : null;
      })
    : null;

export const GLASS_CONTROL_SIZE = 44;
const ICON_SIZE = 20;

const styles = StyleSheet.create({
  face: { alignItems: "center", height: GLASS_CONTROL_SIZE, justifyContent: "center" },
  fallback: { borderWidth: StyleSheet.hairlineWidth },
  icon: { height: ICON_SIZE, width: ICON_SIZE },
  lightEdge: {
    boxShadow: "0 0 0 0.5px rgba(9, 9, 11, 0.1), 0 4px 16px rgba(9, 9, 11, 0.08)",
  },
  outline: { borderCurve: "continuous", borderRadius: GLASS_CONTROL_SIZE / 2 },
  row: { flexDirection: "row" },
  shape: { borderCurve: "continuous", borderRadius: GLASS_CONTROL_SIZE / 2, overflow: "hidden" },
});

export interface GlassControlProps {
  children: ReactNode;
  interactive?: boolean;
}

export const GlassControl = ({ children, interactive = true }: GlassControlProps) => {
  const { colorScheme } = useColorScheme();
  const scheme = useResolvedScheme();

  return (
    <View style={[styles.outline, scheme === "light" && styles.lightEdge]}>
      {LiquidGlassView ? (
        <LiquidGlassView
          style={[styles.shape, styles.row]}
          glassEffectStyle="regular"
          colorScheme={colorScheme ?? "auto"}
          isInteractive={interactive}
        >
          {children}
        </LiquidGlassView>
      ) : (
        <View
          className="border-border/60 bg-card/85"
          style={[styles.shape, styles.row, styles.fallback]}
        >
          {children}
        </View>
      )}
    </View>
  );
};

export interface GlassIconGlyphProps {
  icon: NativeIconName;
  disabled?: boolean;
}

export const GlassIconGlyph = ({ icon, disabled = false }: GlassIconGlyphProps) => {
  const theme = useTheme();

  return (
    <View pointerEvents="none" style={[styles.face, { width: GLASS_CONTROL_SIZE }]}>
      <Image
        source={NATIVE_ICONS[icon]}
        style={[styles.icon, { tintColor: disabled ? theme.tertiary : theme.foreground }]}
      />
    </View>
  );
};

export interface GlassIconPressableProps {
  icon: NativeIconName;
  accessibilityLabel: string;
  onPress: () => void;
  disabled?: boolean;
  testID?: string;
}

export const GlassIconPressable = ({
  icon,
  accessibilityLabel,
  onPress,
  disabled = false,
  testID,
}: GlassIconPressableProps) => (
  <Pressable
    testID={testID}
    onPress={onPress}
    disabled={disabled}
    hitSlop={4}
    accessibilityRole="button"
    accessibilityLabel={accessibilityLabel}
    accessibilityState={{ disabled }}
    className="active:opacity-60"
  >
    <GlassIconGlyph icon={icon} disabled={disabled} />
  </Pressable>
);

export const GlassIconButton = (props: GlassIconPressableProps) => (
  <GlassControl interactive={props.disabled !== true}>
    <GlassIconPressable {...props} />
  </GlassControl>
);
