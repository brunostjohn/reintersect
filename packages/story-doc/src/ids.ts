import type { Node } from "@tiptap/pm/model";
import type { Transform } from "@tiptap/pm/transform";
import { STORY_BLOCK_ID_ATTR } from "@reintersect/tiptap/isomorphic/story/attrs";
import { Array, HashSet, Option, Predicate, Schema } from "effect";
import { childPositions, type LocatedNode } from "./anchors.ts";

interface IdCarrier {
  readonly pos: number;
  readonly blockId: Option.Option<string>;
}

interface IdOccurrence {
  readonly pos: number;
  readonly blockId: string;
}

const idCarriers = (parent: LocatedNode): ReadonlyArray<IdCarrier> =>
  Array.flatMap(childPositions(parent.node, parent.pos + 1), (child) => [
    ...(Predicate.hasProperty(child.node.attrs, STORY_BLOCK_ID_ATTR)
      ? [
          {
            pos: child.pos,
            blockId: Schema.decodeUnknownOption(Schema.NonEmptyString)(
              child.node.attrs[STORY_BLOCK_ID_ATTR],
            ),
          },
        ]
      : []),
    ...idCarriers(child),
  ]);

const carriersIn = (doc: Node) => idCarriers({ node: doc, pos: -1 });

const occurrencesOf = (carriers: ReadonlyArray<IdCarrier>) =>
  Array.filterMap(carriers, ({ pos, blockId }) =>
    Option.map(blockId, (id) => ({ pos, blockId: id })),
  );

export const blockIdOccurrences = (doc: Node) => occurrencesOf(carriersIn(doc));

export const repeatedIds = (occurrences: ReadonlyArray<IdOccurrence>) =>
  HashSet.fromIterable(
    Array.getSomes(
      Array.mapAccum(
        occurrences,
        HashSet.empty<string>(),
        (seen, { blockId }) =>
          [
            HashSet.add(seen, blockId),
            Option.liftPredicate(blockId, () => HashSet.has(seen, blockId)),
          ] as const,
      )[1],
    ),
  );

const duplicateKeepers = (tr: Transform, duplicates: ReadonlyArray<IdOccurrence>) => {
  const originals = new Map(
    Array.map(
      Array.reverse(occurrencesOf(carriersIn(tr.before))),
      ({ pos, blockId }) => [blockId, pos] as const,
    ),
  );
  const back = tr.mapping.invert();
  const isPreExisting = ({ pos, blockId }: IdOccurrence) =>
    Option.exists(Option.fromNullable(originals.get(blockId)), (original) => {
      const mapped = back.mapResult(pos, 1);

      return !mapped.deleted && mapped.pos === original;
    });
  const anchored = HashSet.fromIterable(
    Array.map(Array.filter(duplicates, isPreExisting), ({ blockId }) => blockId),
  );

  return HashSet.fromIterable(
    Array.filterMap(duplicates, (occurrence, index) =>
      Option.liftPredicate(occurrence.pos, () =>
        HashSet.has(anchored, occurrence.blockId)
          ? isPreExisting(occurrence)
          : Option.contains(
              Array.findFirstIndex(duplicates, ({ blockId }) => blockId === occurrence.blockId),
              index,
            ),
      ),
    ),
  );
};

export const normalizeCoreIds = (tr: Transform, newBlockId: () => string) => {
  const carriers = carriersIn(tr.doc);
  const occurrences = occurrencesOf(carriers);
  const repeated = repeatedIds(occurrences);
  const duplicates = Array.filter(occurrences, ({ blockId }) => HashSet.has(repeated, blockId));
  const keepers = Array.isNonEmptyReadonlyArray(duplicates)
    ? duplicateKeepers(tr, duplicates)
    : HashSet.empty<number>();
  const keeps = ({ pos, blockId }: IdCarrier) =>
    Option.exists(blockId, (id) => !HashSet.has(repeated, id) || HashSet.has(keepers, pos));

  Array.forEach(
    Array.filter(carriers, (carrier) => !keeps(carrier)),
    ({ pos }) => tr.setNodeAttribute(pos, STORY_BLOCK_ID_ATTR, newBlockId()),
  );
};
