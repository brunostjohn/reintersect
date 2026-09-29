import type { JSONContent } from "@tiptap/core";
import { decodeProvenanceAttrs } from "@reintersect/tiptap/isomorphic";
import { Array, Either, HashMap, HashSet, Option, pipe } from "effect";

interface ResourceCitation {
  readonly ref: string;
  readonly key: string;
}

const resourceCitations = (node: JSONContent): readonly ResourceCitation[] => [
  ...pipe(
    node.marks ?? [],
    Array.filter((mark) => mark.type === "provenance"),
    Array.flatMap((mark) =>
      Either.match(decodeProvenanceAttrs(mark.attrs), {
        onLeft: () => [],
        onRight: ({ sources }) =>
          Array.filterMap(sources, (source) =>
            source.kind === "resource"
              ? Option.some({
                  ref: source.ref,
                  key: `${source.ref}:${source.part.partId}:${source.quote}`,
                })
              : Option.none(),
          ),
      }),
    ),
  ),
  ...pipe(node.content ?? [], Array.flatMap(resourceCitations)),
];

const distinctResourceCitations = (document: JSONContent) =>
  Array.dedupeWith(resourceCitations(document), (left, right) => left.key === right.key);

export const countResourceCitations = (document: JSONContent) =>
  HashSet.size(HashSet.fromIterable(Array.map(resourceCitations(document), ({ key }) => key)));

export const countResourceCitationsByRef = (document: JSONContent) =>
  Array.reduce(
    distinctResourceCitations(document),
    HashMap.empty<string, number>(),
    (counts, { ref }) =>
      HashMap.modifyAt(counts, ref, (existing) =>
        Option.some(Option.getOrElse(existing, () => 0) + 1),
      ),
  );
