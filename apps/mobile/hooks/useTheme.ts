import type { ThemeScheme } from "@/lib/theme";
import { useColorScheme } from "nativewind";
import { THEME } from "@/lib/theme";

export const useResolvedScheme = (): ThemeScheme => {
  const { colorScheme } = useColorScheme();
  return colorScheme ?? "light";
};

export const useTheme = () => {
  const scheme = useResolvedScheme();
  return THEME[scheme];
};
