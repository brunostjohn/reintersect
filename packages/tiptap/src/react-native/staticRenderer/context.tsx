import type { ReactNode } from "react";
import type { PressGuard, TiptapContentOptions, TiptapContentSurface } from "./types";
import { createContext, useContext } from "react";

const TiptapContentContext = createContext<TiptapContentOptions>({});

const passPress: PressGuard = (onPress) => onPress;

const BLOCK_FRAMES = {
  page: { edge: "border-border/70", fill: "bg-background", rule: "border-border/70" },
  thread: {
    edge: "border-card-foreground/15",
    fill: "bg-transparent",
    rule: "border-card-foreground/10",
  },
} as const satisfies Record<TiptapContentSurface, Record<"edge" | "fill" | "rule", string>>;

export interface TiptapContentProviderProps extends TiptapContentOptions {
  children: ReactNode;
}

export const TiptapContentProvider = ({ children, ...options }: TiptapContentProviderProps) => (
  <TiptapContentContext.Provider value={options}>{children}</TiptapContentContext.Provider>
);

export const useTiptapContentOptions = () => useContext(TiptapContentContext);

export const usePressGuard = () => useTiptapContentOptions().guardPress ?? passPress;

export const useBlockFrame = () => BLOCK_FRAMES[useTiptapContentOptions().surface ?? "page"];
