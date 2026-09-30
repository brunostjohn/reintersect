import type { SocialEmbedTarget } from "./types";

const SOCIAL_ESTIMATED_HEIGHTS = {
  x: 420,
  instagram: 640,
} as const satisfies Record<SocialEmbedTarget["_tag"], number>;

const measuredHeights = new Map<string, number>();

export const rememberEmbedHeight = (url: string, height: number) => {
  measuredHeights.set(url, height);
};

export const embedStartHeight = (target: SocialEmbedTarget, url: string) =>
  measuredHeights.get(url) ?? SOCIAL_ESTIMATED_HEIGHTS[target._tag];
