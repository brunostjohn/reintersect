import { useState } from "react";
import { useWindowDimensions } from "react-native";
import { FIT_MAX_SHARE } from "@/components/native/GlassSheet";

export interface FitListHeightOptions {
  readonly estimate: number;
  readonly reserved: number;
}

export const useFitListHeight = ({ estimate, reserved }: FitListHeightOptions) => {
  const { height } = useWindowDimensions();
  const [measured, setMeasured] = useState<number | null>(null);

  return {
    height: Math.max(0, Math.min(measured ?? estimate, height * FIT_MAX_SHARE - reserved)),
    onContentSizeChange: (_width: number, contentHeight: number) => {
      if (contentHeight > 0) setMeasured(Math.ceil(contentHeight));
    },
  };
};
