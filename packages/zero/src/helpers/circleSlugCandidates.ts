import { createId } from "@paralleldrive/cuid2";
import { Array, Schema } from "effect";

export const CircleSlugSuffixesSchema = Schema.Array(
  Schema.String.pipe(Schema.pattern(/^[a-z0-9]{2,12}$/)),
).pipe(Schema.minItems(1), Schema.maxItems(12));

interface CircleSlugCandidatesOptions {
  readonly slug: string;
  readonly suffixes: readonly string[];
}

export const createCircleSlugSuffixes = () =>
  Array.map([2, 4, 6, 12], (length) => createId().slice(-length));

export const circleSlugCandidates = ({ slug, suffixes }: CircleSlugCandidatesOptions) => [
  slug,
  ...Array.map(suffixes, (suffix) => `${slug}-${suffix}`),
];
