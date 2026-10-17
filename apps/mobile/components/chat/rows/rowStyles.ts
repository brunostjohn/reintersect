import type { ThemeTokens } from "@reintersect/ui-react-native/theme";
import type { PressableStateCallbackType } from "react-native";
import { SANS_FONT_FAMILY } from "@reintersect/ui-react-native";
import { THEME } from "@reintersect/ui-react-native/theme";
import { StyleSheet } from "react-native";

export const ROW_FONT = { fontFamily: SANS_FONT_FAMILY } as const;

export const FILL_ROW = { flexBasis: "0%", flexGrow: 1, flexShrink: 1 } as const;

export const PRESSED_OPACITY = 0.7;

const pressedStyles = StyleSheet.create({ dim: { opacity: PRESSED_OPACITY } });

export const pressedOpacity = ({ pressed }: PressableStateCallbackType) =>
  pressed ? pressedStyles.dim : null;

export const byScheme = <T>(build: (theme: ThemeTokens) => T) => ({
  dark: build(THEME.dark),
  light: build(THEME.light),
});
