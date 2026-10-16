import { createContext, useContext } from "react";

export const BlockLiveContext = createContext(true);

export const useBlockLive = () => useContext(BlockLiveContext);
