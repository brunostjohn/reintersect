import { Array } from "effect";

export const RESERVED_CIRCLE_SLUGS = ["all"] as const;

export const isReservedCircleSlug = (slug: string) =>
  Array.contains(RESERVED_CIRCLE_SLUGS, slug.trim().toLowerCase());
