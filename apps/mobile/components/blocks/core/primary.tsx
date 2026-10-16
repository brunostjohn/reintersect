import type { PrimaryZone } from "@reintersect/tiptap/isomorphic/blockUiView";
import { createContext, useContext } from "react";

export type ActionScope = "root" | "form";

export const BlockUiPrimaryContext = createContext<PrimaryZone>("none");

export const ActionScopeContext = createContext<ActionScope | undefined>(undefined);

export const useBlockUiPrimary = () => useContext(BlockUiPrimaryContext);

export const useActionScope = () => useContext(ActionScopeContext);
