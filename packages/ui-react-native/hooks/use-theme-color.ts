/**
 * Learn more about light and dark modes:
 * https://docs.expo.dev/guides/color-schemes/
 */

import { Colors } from "#constants/theme.ts";
import { useColorScheme } from "#hooks/use-color-scheme.ts";

export function useThemeColor(
  props: { light?: string; dark?: string },
  colorName: keyof typeof Colors.light & keyof typeof Colors.dark,
) {
  const theme = useColorScheme() ?? "light";
  const themeNormalized = theme === "unspecified" ? "light" : theme;
  const colorFromProps = props[themeNormalized];

  if (colorFromProps) {
    return colorFromProps;
  }
  return Colors[themeNormalized][colorName];
}
