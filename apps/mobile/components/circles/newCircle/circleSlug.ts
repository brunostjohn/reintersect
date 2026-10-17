import { isReservedCircleSlug } from "@reintersect/effect/schema";
import { circleSlugCandidates } from "@reintersect/zero/helpers";
import slugify from "slugify";

export const circleNameSlug = (name: string) =>
  slugify(name, { lower: true, strict: true, trim: true }).replace(/-+/g, "-") || "circle";

interface AvailableCircleSlugOptions {
  readonly slug: string;
  readonly suffixes: ReadonlyArray<string>;
  readonly occupied: ReadonlyArray<string>;
}

export const availableCircleSlug = ({ slug, suffixes, occupied }: AvailableCircleSlugOptions) =>
  circleSlugCandidates({ slug, suffixes }).find(
    (candidate) => !(isReservedCircleSlug(candidate) || occupied.includes(candidate)),
  );
