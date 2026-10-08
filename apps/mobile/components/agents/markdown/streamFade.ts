import { createContext, useContext } from "react";

export const StreamFadeContext = createContext(false);

export const useStreamFade = () => useContext(StreamFadeContext);
