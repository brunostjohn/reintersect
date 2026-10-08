import { useTheme } from "@/hooks/useTheme";

export const useNativeHeaderOptions = () => {
  const theme = useTheme();

  return {
    contentStyle: { backgroundColor: theme.background },
    headerBackButtonDisplayMode: "minimal" as const,
    headerLargeTitleShadowVisible: false,
    headerLargeTitleStyle: { color: theme.foreground },
    headerShadowVisible: false,
    headerTintColor: theme.primary,
    headerTitleStyle: { color: theme.foreground },
    headerTransparent: true,
    scrollEdgeEffects: {
      bottom: "soft" as const,
      left: "automatic" as const,
      right: "automatic" as const,
      top: "soft" as const,
    },
  };
};
