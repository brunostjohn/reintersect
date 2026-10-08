import { API_URL } from "@/lib/constants";

interface CircleBannerOptions {
  image: string | null;
  slug: string;
  headers: Record<string, string>;
}

export interface CircleBannerSource {
  uri: string;
  headers?: Record<string, string>;
}

export const circleBannerSource = ({
  image,
  slug,
  headers,
}: CircleBannerOptions): CircleBannerSource =>
  image
    ? { headers, uri: `${API_URL}/asset/banner/${image}` }
    : { uri: `https://avatar.vercel.sh/${slug}` };
