import type { NativeSheetAction } from "@/components/native/types";
import { Text } from "@reintersect/ui-react-native";
import { useColorScheme } from "nativewind";
import { Image, Platform, Pressable, StyleSheet, View } from "react-native";
import { NATIVE_SHEET_ICONS, sheetActionVariant } from "@/components/native/types";
import { useTheme } from "@/hooks/useTheme";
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

export const SHEET_ACTION_SIZE = 44;
const SHEET_ICON_SIZE = 20;

const styles = StyleSheet.create({
  control: { height: SHEET_ACTION_SIZE, width: SHEET_ACTION_SIZE },
  shape: { borderRadius: SHEET_ACTION_SIZE / 2, overflow: "hidden" },
  icon: { height: SHEET_ICON_SIZE, width: SHEET_ICON_SIZE },
});

export interface SheetActionButtonProps {
  action: NativeSheetAction;
  kind: "cancel" | "confirm";
}

export const SheetActionButton = ({ action, kind }: SheetActionButtonProps) => {
  const theme = useTheme();
  const { colorScheme } = useColorScheme();
  const disabled = action.disabled === true;
  const prominent = !disabled && sheetActionVariant(action, kind) === "prominent";
  const iconColor = prominent ? theme.brandForeground : theme.foreground;
  const tintColor = prominent ? theme.brand : undefined;

  const control = (
    <Pressable
      testID={action.testID}
      onPress={action.onPress}
      disabled={disabled}
      hitSlop={4}
      accessibilityRole="button"
      accessibilityLabel={action.accessibilityLabel ?? action.label}
      accessibilityState={{ disabled }}
      className="items-center justify-center active:opacity-60"
      style={styles.control}
    >
      <Image
        source={NATIVE_ICONS[action.icon ?? NATIVE_SHEET_ICONS[kind]]}
        style={[styles.icon, { tintColor: disabled ? theme.tertiary : iconColor }]}
      />
    </Pressable>
  );

  if (LiquidGlassView) {
    return (
      <LiquidGlassView
        key={tintColor ?? "plain"}
        style={styles.shape}
        glassEffectStyle="regular"
        colorScheme={colorScheme ?? "auto"}
        tintColor={tintColor}
        isInteractive={!disabled}
      >
        {control}
      </LiquidGlassView>
    );
  }

  return (
    <View style={[styles.shape, { backgroundColor: prominent ? theme.brand : theme.muted }]}>
      {control}
    </View>
  );
};

export interface SheetHeaderProps {
  title: string;
  cancel?: NativeSheetAction;
  confirm?: NativeSheetAction;
}

export const SheetHeader = ({ title, cancel, confirm }: SheetHeaderProps) => (
  <View className="flex-row items-center gap-2 px-4 pt-4 pb-2">
    <View style={styles.control}>
      {cancel ? <SheetActionButton action={cancel} kind="cancel" /> : null}
    </View>
    <Text
      accessibilityRole="header"
      numberOfLines={2}
      className="flex-1 text-center font-semibold text-[17px] leading-[22px]"
    >
      {title}
    </Text>
    <View style={styles.control}>
      {confirm ? <SheetActionButton action={confirm} kind="confirm" /> : null}
    </View>
  </View>
);
