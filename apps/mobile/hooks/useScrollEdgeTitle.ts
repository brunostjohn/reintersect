import { useTheme } from "@/hooks/useTheme";

export const useScrollEdgeTitle = (title: string, visible: boolean) => {
  const theme = useTheme();

  return {
    headerTitleStyle: { color: visible ? theme.foreground : "transparent" },
    title,
  };
};
