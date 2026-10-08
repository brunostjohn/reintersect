import { API_URL } from "@/lib/constants";

const BANNER_WIDTH = 2048;

interface CircleBannerOptions {
  image: string | null;
  imageTransformedAt: number | null | undefined;
  slug: string;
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
  headers,
}: CircleBannerOptions): CircleBannerSource => {
  if (!image) return { uri: `https://avatar.vercel.sh/${slug}` };

  const uri = `${API_URL}/asset/banner/${image}`;
  return { headers, uri: imageTransformedAt == null ? uri : `${uri}?w=${BANNER_WIDTH}&f=webp` };
};
