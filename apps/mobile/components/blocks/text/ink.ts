import type { THEME } from "@/lib/theme";
import { createContext, useContext } from "react";
import { useTheme } from "@/hooks/useTheme";

export type Ink = "neutral" | "muted";

const INK_TOKEN = {
  neutral: "foreground",
  muted: "toneNeutralInk",
} as const satisfies { readonly [Key in Ink]: keyof (typeof THEME)["light"] };

export const InkContext = createContext<Ink>("neutral");

export const useInkColor = () => useTheme()[INK_TOKEN[useContext(InkContext)]];
