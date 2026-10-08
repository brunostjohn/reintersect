import { useResolvedScheme } from "@/hooks/useTheme";

const STATUS_COLORS = {
  success: { dark: "#4ade80", light: "#16a34a" },
  warning: { dark: "#fbbf24", light: "#d97706" },
} as const;

export const useStatusColor = (tone: keyof typeof STATUS_COLORS) => {
  const scheme = useResolvedScheme();
  return STATUS_COLORS[tone][scheme];
};
