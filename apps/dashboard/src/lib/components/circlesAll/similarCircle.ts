import { Array, Option } from "effect";
import { compareMatches, createMatchIndex } from "$lib/search/fuzzyMatch";
import { normalize } from "$lib/search/textMatch";

export const SIMILAR_NAME_MIN_LENGTH = 3;

export interface SimilarCandidate {
  readonly name: string;
  readonly slug: string;
}

export const similarCircle = <C extends SimilarCandidate>(
  circles: ReadonlyArray<C>,
  name: string,
) => {
  if (normalize(name).length < SIMILAR_NAME_MIN_LENGTH) return Option.none<C>();

  const index = createMatchIndex(circles, (circle) => ({
    title: circle.name,
    aliases: [circle.slug.replaceAll("-", " ")],
  }));

  return Array.head(index.search(name).toSorted(compareMatches)).pipe(
    Option.map(({ item }) => item),
  );
};
