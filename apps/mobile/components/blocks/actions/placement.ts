import type { ButtonPresentation } from "@reintersect/tiptap/isomorphic/blockUiView";
import { createContext, useContext } from "react";

export interface ZonePlacement {
  readonly presentation: ButtonPresentation;
  readonly stretch: boolean;
}

export const ZonePlacementContext = createContext<ZonePlacement | undefined>(undefined);

export const useZonePlacement = () => useContext(ZonePlacementContext);
