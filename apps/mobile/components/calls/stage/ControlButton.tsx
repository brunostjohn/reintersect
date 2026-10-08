import type { LucideIcon } from "lucide-react-native";
import { THEME } from "@reintersect/ui-react-native";
import { Platform, Pressable, View } from "react-native";
import { Icon } from "@/components/native/Icon";
import { loadOptionalModule } from "@/lib/optionalNativeModule";

type GlassModule = typeof import("expo-glass-effect");

export type ControlTone = "glass" | "on" | "destructive";

const LiquidGlassView =
  Platform.OS === "ios"
    ? loadOptionalModule("ExpoGlassEffect", () => {
        const glass = require("expo-glass-effect") as GlassModule;
        return glass.isLiquidGlassAvailable() ? glass.GlassView : null;
      })
    : null;

const WHITE = "#FFFFFF";
const BLACK = "#000000";

const GLASS_TINT: Record<ControlTone, string | undefined> = {
  glass: undefined,
  on: WHITE,
  destructive: THEME.dark.destructive,
};

const ICON_COLOR: Record<ControlTone, string> = {
  glass: WHITE,
  on: BLACK,
  destructive: WHITE,
};

const FALLBACK_FILL: Record<ControlTone, string> = {
  glass: "bg-white/20",
  on: "bg-white",
  destructive: "bg-destructive",
};

export const CONTROL_SIZE = 52;

export interface ControlButtonProps {
  icon: LucideIcon;
  label: string;
  tone?: ControlTone;
  size?: number;
  onPress?: () => void;
}

export const ControlButton = ({
  icon,
  label,
  tone = "glass",
  size = CONTROL_SIZE,
  onPress,
}: ControlButtonProps) => {
  const box = { height: size, width: size };
  const shape = { borderRadius: size / 2, overflow: "hidden" as const };
  const glyph = <Icon icon={icon} size={Math.round(size * 0.4)} color={ICON_COLOR[tone]} />;
  const body =
    onPress === undefined ? (
      <View
        accessible
        accessibilityRole="button"
        accessibilityLabel={label}
        className="items-center justify-center"
        style={box}
      >
        {glyph}
      </View>
    ) : (
      <Pressable
        onPress={onPress}
        accessibilityRole="button"
        accessibilityLabel={label}
        className="items-center justify-center active:opacity-70"
        style={box}
      >
        {glyph}
      </Pressable>
    );

  if (LiquidGlassView) {
    return (
      <LiquidGlassView
        style={shape}
        glassEffectStyle="regular"
        colorScheme="dark"
        tintColor={GLASS_TINT[tone]}
        isInteractive={onPress !== undefined}
      >
        {body}
      </LiquidGlassView>
    );
  }

  return (
    <View className={FALLBACK_FILL[tone]} style={shape}>
      {body}
    </View>
  );
};
