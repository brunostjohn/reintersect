import type { LucideIcon } from "lucide-react-native";
import { cn } from "@reintersect/ui-react-native";
import { useColorScheme } from "nativewind";
import { Platform, Pressable, StyleSheet, View } from "react-native";
import { Icon } from "@/components/native/Icon";
import { loadOptionalModule } from "@/lib/optionalNativeModule";

type GlassModule = typeof import("expo-glass-effect");

const LiquidGlassView =
  Platform.OS === "ios"
    ? loadOptionalModule("ExpoGlassEffect", () => {
        const glass = require("expo-glass-effect") as GlassModule;
        return glass.isLiquidGlassAvailable() ? glass.GlassView : null;
      })
    : null;

const CONTROL_SIZE = 44;
const ICON_SIZE = 20;

const styles = StyleSheet.create({
  control: { height: CONTROL_SIZE, width: CONTROL_SIZE },
  shape: { borderRadius: CONTROL_SIZE / 2, overflow: "hidden" },
});

export interface GlassIconButtonProps {
  icon: LucideIcon;
  accessibilityLabel: string;
  onPress: () => void;
  disabled?: boolean;
}

export const GlassIconButton = ({
  icon,
  accessibilityLabel,
  onPress,
  disabled = false,
}: GlassIconButtonProps) => {
  const { colorScheme } = useColorScheme();

  const control = (
    <Pressable
      onPress={onPress}
      disabled={disabled}
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel}
      accessibilityState={{ disabled }}
      className={cn("items-center justify-center active:opacity-60", disabled && "opacity-40")}
      style={styles.control}
    >
      <Icon icon={icon} size={ICON_SIZE} tone="label" />
    </Pressable>
  );

  if (LiquidGlassView) {
    return (
      <LiquidGlassView
        style={styles.shape}
        glassEffectStyle="regular"
        colorScheme={colorScheme ?? "auto"}
        isInteractive
      >
        {control}
      </LiquidGlassView>
    );
  }

  return (
    <View className="bg-muted" style={styles.shape}>
      {control}
    </View>
  );
};
