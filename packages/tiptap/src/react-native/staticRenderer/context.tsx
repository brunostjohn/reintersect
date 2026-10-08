import type { ReactNode } from "react";
import type { TiptapContentOptions } from "./types";
import { createContext, useContext } from "react";

const TiptapContentContext = createContext<TiptapContentOptions>({});

export interface TiptapContentProviderProps extends TiptapContentOptions {
  children: ReactNode;
}

export const TiptapContentProvider = ({ children, ...options }: TiptapContentProviderProps) => (
  <TiptapContentContext.Provider value={options}>{children}</TiptapContentContext.Provider>
);

export const useTiptapContentOptions = () => useContext(TiptapContentContext);
