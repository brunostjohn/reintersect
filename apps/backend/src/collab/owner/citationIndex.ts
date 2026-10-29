import type { Node } from "@tiptap/pm/model";
import type { StoryCitationIndex } from "#collab/owner/types";
import type { StoryCitationChange, StoryCitationRef } from "#collab/types";
import { Array, HashMap, Option, Order, Schema } from "effect";
import {
  blockIdOf,
  citationRefsOf,
  normalizeCitations,
  sameCitation,
} from "#collab/owner/citations";
import { StoryCitationRefKindSchema } from "#collab/types";

type BlockCitations = readonly [string, ReadonlyArray<StoryCitationRef>];

interface PersistedCitationRow {
  readonly blockId: string;
  readonly refKind: string;
  readonly refId: string;
}

const sameCitations = Array.getEquivalence(sameCitation);

const byBlockId = Order.mapInput(Order.string, ({ blockId }: StoryCitationChange) => blockId);

const blocksIndex = (entries: ReadonlyArray<BlockCitations>) =>
  Array.reduce(
    entries,
    HashMap.empty<string, ReadonlyArray<StoryCitationRef>>(),
    (blocks, [blockId, refs]) =>
      HashMap.modifyAt(blocks, blockId, (current) =>
        Option.some(
          normalizeCitations([
            ...Option.getOrElse(current, () => Array.empty<StoryCitationRef>()),
            ...refs,
          ]),
        ),
      ),
  );

const blockCitations = (node: Node): ReadonlyArray<BlockCitations> =>
  Array.flatMap(node.children, (child) => [
    ...Option.toArray(
      Option.map(blockIdOf(child), (blockId): BlockCitations => [blockId, citationRefsOf(child)]),
    ),
    ...blockCitations(child),
  ]);

const citationIndexOf = (core: Node) => ({
  core: Option.some(core),
  blocks: blocksIndex(
    Array.filter(blockCitations(core), (entry) => Array.isNonEmptyReadonlyArray(entry[1])),
  ),
});

const citationChanges = (previous: StoryCitationIndex, next: StoryCitationIndex) =>
  Array.sort(
    [
      ...Array.filterMap(Array.fromIterable(next.blocks), ([blockId, refs]) =>
        Option.liftPredicate(
          { blockId, refs },
          () =>
            !Option.exists(HashMap.get(previous.blocks, blockId), (current) =>
              sameCitations(current, refs),
            ),
        ),
      ),
      ...Array.filterMap(Array.fromIterable(HashMap.keys(previous.blocks)), (blockId) =>
        Option.liftPredicate(
          { blockId, refs: Array.empty<StoryCitationRef>() },
          () => !HashMap.has(next.blocks, blockId),
        ),
      ),
    ],
    byBlockId,
  );

export const persistedCitationIndex = (rows: ReadonlyArray<PersistedCitationRow>) => ({
  core: Option.none<Node>(),
  blocks: blocksIndex(
    Array.filterMap(rows, ({ blockId, refKind, refId }) =>
      Option.map(
        Schema.decodeUnknownOption(StoryCitationRefKindSchema)(refKind),
        (kind): BlockCitations => [blockId, [{ refKind: kind, refId }]],
      ),
    ),
  ),
});

export const refreshCitations = (previous: StoryCitationIndex, core: Node) => {
  if (Option.exists(previous.core, (indexedCore) => indexedCore === core)) {
    return { index: previous, changes: Array.empty<StoryCitationChange>() };
  }

  const index = citationIndexOf(core);

  return { index, changes: citationChanges(previous, index) };
};
