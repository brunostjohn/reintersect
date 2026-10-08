import type { NativeSheetAction } from "@/components/native/types";
import { Stack } from "expo-router";
import { NATIVE_SHEET_ICONS, sheetActionVariant } from "@/components/native/types";
import { useTheme } from "@/hooks/useTheme";
import { NATIVE_ICONS } from "@/lib/nativeIcons.generated";

export interface SheetToolbarProps {
  cancel?: NativeSheetAction;
  confirm?: NativeSheetAction;
}

export const SheetToolbar = ({ cancel, confirm }: SheetToolbarProps) => {
  const theme = useTheme();
  const confirmDisabled = confirm?.disabled === true;
  const confirmProminent =
    confirm !== undefined &&
    !confirmDisabled &&
    sheetActionVariant(confirm, "confirm") === "prominent";
  const confirmTint = confirmProminent ? theme.brand : theme.foreground;

  return (
    <>
      {cancel === undefined ? null : (
        <Stack.Toolbar placement="left">
          <Stack.Toolbar.Button
            icon={NATIVE_ICONS[cancel.icon ?? NATIVE_SHEET_ICONS.cancel]}
            iconRenderingMode="template"
            tintColor={theme.foreground}
            accessibilityLabel={cancel.accessibilityLabel ?? cancel.label}
            disabled={cancel.disabled}
            onPress={cancel.onPress}
          />
        </Stack.Toolbar>
      )}
      {confirm === undefined ? null : (
        <Stack.Toolbar placement="right">
          <Stack.Toolbar.Button
            icon={NATIVE_ICONS[confirm.icon ?? NATIVE_SHEET_ICONS.confirm]}
            iconRenderingMode="template"
            variant={confirmProminent ? "prominent" : "plain"}
            tintColor={confirmDisabled ? theme.tertiary : confirmTint}
            accessibilityLabel={confirm.accessibilityLabel ?? confirm.label}
            disabled={confirmDisabled}
            onPress={confirm.onPress}
          />
        </Stack.Toolbar>
      )}
    </>
  );
};
