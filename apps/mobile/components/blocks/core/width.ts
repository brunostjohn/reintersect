import type { LayoutChangeEvent } from "react-native";
import { createContext, useCallback, useContext, useState } from "react";
import { useWindowDimensions } from "react-native";

export const BLOCK_HOST_INSET_PX = 32;

const WIDTH_TOLERANCE_PX = 0.5;

export const BlockWidthContext = createContext<number | undefined>(undefined);

export const useBlockWidth = () => {
  const provided = useContext(BlockWidthContext);
  const { width } = useWindowDimensions();

  return provided ?? Math.max(0, width - BLOCK_HOST_INSET_PX);
};

export const useMeasuredWidth = (inset = 0) => {
  const seed = Math.max(0, useBlockWidth() - inset);
  const [measured, setMeasured] = useState<number>();
  const width = measured ?? seed;
  const onLayout = useCallback(
    ({ nativeEvent }: LayoutChangeEvent) => {
      if (Math.abs(nativeEvent.layout.width - width) > WIDTH_TOLERANCE_PX) {
        setMeasured(nativeEvent.layout.width);
      }
    },
    [width],
  );

  return { width, onLayout };
};
