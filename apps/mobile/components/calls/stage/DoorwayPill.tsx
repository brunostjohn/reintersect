import type { LucideIcon } from "lucide-react-native";
import type { ReactNode } from "react";
import { cn, hslWithAlpha, Text } from "@reintersect/ui-react-native";
import { BRAND, BRAND_DARK } from "@reintersect/ui-react-native/theme";
import { useColorScheme } from "nativewind";
import { ActivityIndicator, Platform, Pressable, StyleSheet, View } from "react-native";
import { Icon } from "@/components/native/Icon";
import { useResolvedScheme, useTheme } from "@/hooks/useTheme";
import { haptics } from "@/lib/haptics";
import { loadOptionalModule } from "@/lib/optionalNativeModule";

type GlassModule = typeof import("expo-glass-effect");

const LiquidGlassView =
  Platform.OS === "ios"
    ? loadOptionalModule("ExpoGlassEffect", () => {
        const glass = require("expo-glass-effect") as GlassModule;
        return glass.isLiquidGlassAvailable() ? glass.GlassView : null;
      })
    : null;

export const DOORWAY_CONTROL_SIZE = 48;

const WHITE = "#FFFFFF";
const OFF_TINT_ALPHA = 0.22;
const LIGHT_SURFACE_ALPHA = 0.82;

const styles = StyleSheet.create({
  shape: { borderRadius: DOORWAY_CONTROL_SIZE / 2, overflow: "hidden" },
  frame: { borderRadius: DOORWAY_CONTROL_SIZE / 2 },
  grow: { flex: 1 },
  lightEdge: {
    boxShadow: "0 0 0 0.5px rgba(9, 9, 11, 0.12), 0 4px 16px rgba(9, 9, 11, 0.1)",
  },
});

type GlassTone = "join" | "neutral" | "off";

const FALLBACK_FILL: Record<GlassTone, string> = {
  join: "bg-brand-600",
  neutral: "border border-border bg-elevated",
  off: "border border-destructive/25 bg-destructive/15",
};

interface DoorwayGlassProps {
  tone: GlassTone;
  interactive: boolean;
  grow?: boolean;
  children: ReactNode;
}

const DoorwayGlass = ({ tone, interactive, grow = false, children }: DoorwayGlassProps) => {
  const theme = useTheme();
  const scheme = useResolvedScheme();
  const { colorScheme } = useColorScheme();
  const brand = scheme === "dark" ? BRAND_DARK : BRAND;
  const tints: Record<GlassTone, string | undefined> = {
    join: brand,
    neutral: scheme === "light" ? hslWithAlpha(theme.elevated, LIGHT_SURFACE_ALPHA) : undefined,
    off: hslWithAlpha(theme.destructive, OFF_TINT_ALPHA),
  };
  const edge = scheme === "light" && tone !== "join" ? styles.lightEdge : undefined;

  if (LiquidGlassView) {
    return (
      <View style={[styles.frame, edge, grow && styles.grow]}>
        <LiquidGlassView
          key={tone}
          style={styles.shape}
          glassEffectStyle="regular"
          colorScheme={colorScheme ?? "auto"}
          tintColor={tints[tone]}
          isInteractive={interactive}
        >
          {children}
        </LiquidGlassView>
      </View>
    );
  }

  return (
    <View className={FALLBACK_FILL[tone]} style={[styles.shape, edge, grow && styles.grow]}>
      {children}
    </View>
  );
};

export interface DoorwayPillProps {
  tone: "join" | "neutral";
  icon: LucideIcon;
  label: string;
  busy?: boolean;
  grow?: boolean;
  testID?: string;
  onPress: () => void;
}

export const DoorwayPill = ({
  tone,
  icon,
  label,
  busy = false,
  grow = false,
  testID,
  onPress,
}: DoorwayPillProps) => {
  const theme = useTheme();
  const color = tone === "join" ? WHITE : theme.foreground;

  return (
    <DoorwayGlass tone={tone} interactive={!busy} grow={grow}>
      <Pressable
        testID={testID}
        accessibilityRole="button"
        accessibilityLabel={label}
        accessibilityState={{ busy, disabled: busy }}
        disabled={busy}
        onPress={() => {
          haptics.press();
          onPress();
        }}
        className={cn(
          "flex-row items-center justify-center gap-2 px-6 active:opacity-70",
          busy && "opacity-80",
        )}
        style={{ height: DOORWAY_CONTROL_SIZE }}
      >
        {busy ? (
          <ActivityIndicator size="small" color={color} />
        ) : (
          <Icon icon={icon} size={20} color={color} />
        )}
        <Text numberOfLines={1} className="font-medium text-[15px]" style={{ color }}>
          {label}
        </Text>
      </Pressable>
    </DoorwayGlass>
  );
};

export interface DoorwayToggleProps {
  icon: LucideIcon;
  label: string;
  off: boolean;
  onPress: () => void;
}

export const DoorwayToggle = ({ icon, label, off, onPress }: DoorwayToggleProps) => {
  const theme = useTheme();

  return (
    <DoorwayGlass tone={off ? "off" : "neutral"} interactive>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={label}
        accessibilityState={{ selected: !off }}
        onPress={() => {
          haptics.select();
          onPress();
        }}
        className="items-center justify-center active:opacity-70"
        style={{ height: DOORWAY_CONTROL_SIZE, width: DOORWAY_CONTROL_SIZE }}
      >
        <Icon icon={icon} size={20} color={off ? theme.destructive : theme.foreground} />
      </Pressable>
    </DoorwayGlass>
  );
};
