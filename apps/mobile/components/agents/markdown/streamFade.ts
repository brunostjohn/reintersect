import { createContext, useContext } from "react";

export const StreamFadeContext = createContext(false);

export const useStreamFade = () => useContext(StreamFadeContext);

export const ArrivalScopeContext = createContext<string | undefined>(undefined);

export const BlockPathContext = createContext("");

export const BlockFreshContext = createContext(false);

export const useBlockFresh = () => useContext(BlockFreshContext);
