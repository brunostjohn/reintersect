import { PixelRatio } from "react-native";

interface ImageVariantWidthOptions {
  readonly layoutWidth: number;
  readonly widths: readonly [number, ...number[]];
}

export const imageVariantWidth = ({ layoutWidth, widths }: ImageVariantWidthOptions) => {
  const pixels = PixelRatio.getPixelSizeForLayoutSize(layoutWidth);

  return widths.find((width) => width >= pixels) ?? widths[widths.length - 1];
};
