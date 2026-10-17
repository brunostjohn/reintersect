import { BANNER_IMAGE_WIDTHS } from "@reintersect/effect/imageVariants";
import { API_URL } from "@/lib/constants";
import { imageVariantWidth } from "@/lib/imageSizing";

interface CircleBannerOptions {
  image: string | null;
  imageTransformedAt: number | null | undefined;
  slug: string;
  width: number;
  headers: Record<string, string>;
}

export interface CircleBannerSource {
  uri: string;
  headers?: Record<string, string>;
}

export const circleBannerSource = ({
  image,
  imageTransformedAt,
  slug,
  width,
  headers,
}: CircleBannerOptions): CircleBannerSource => {
  if (!image) return { uri: `https://avatar.vercel.sh/${slug}` };
  if (/^(?:[a-z][a-z\d+.-]*:|\/\/)/i.test(image)) return { uri: image };

  const uri = `${API_URL}/asset/banner/${image}`;
  const variantWidth = imageVariantWidth({ layoutWidth: width, widths: BANNER_IMAGE_WIDTHS });

  return {
    headers,
    uri: imageTransformedAt == null ? uri : `${uri}?w=${variantWidth}&f=webp`,
  };
};
