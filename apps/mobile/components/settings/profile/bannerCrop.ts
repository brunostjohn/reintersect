import { MEMBER_BANNER_ASPECT } from "@reintersect/effect/schema";

export const BANNER_MAX_OUTPUT = 1500;

interface ImageSize {
  readonly width: number;
  readonly height: number;
}

export const bannerCrop = ({ width, height }: ImageSize) => {
  if (width / height > MEMBER_BANNER_ASPECT) {
    const cropWidth = Math.round(height * MEMBER_BANNER_ASPECT);

    return { originX: Math.round((width - cropWidth) / 2), originY: 0, width: cropWidth, height };
  }

  const cropHeight = Math.round(width / MEMBER_BANNER_ASPECT);

  return { originX: 0, originY: Math.round((height - cropHeight) / 2), width, height: cropHeight };
};
