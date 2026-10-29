import { STORY_BLOCK_ID_ATTR } from "@reintersect/tiptap/isomorphic/story/attrs";
import { type Node, Slice } from "@tiptap/pm/model";
import { type Mapping, ReplaceStep, Transform } from "@tiptap/pm/transform";
import { Array, Either, HashSet, Option } from "effect";
import { blockIdOccurrences, repeatedIds } from "./ids.ts";

export interface DropDuplicatedBlocksOptions {
  readonly before: Node;
  readonly scratch: Transform;
}

export interface DuplicateCopiesOptions {
  readonly before: Node;
  readonly doc: Node;
  readonly mapping: Mapping;
}

interface Occurrence {
  readonly pos: number;
  readonly blockId: string;
}

interface Copy {
  readonly from: number;
  readonly to: number;
}

const deletes = (scratch: Transform, { from, to }: Copy) =>
  Either.match(
    Either.try(() => scratch.maybeStep(new ReplaceStep(from, to, Slice.empty))),
    {
      onLeft: () => false,
      onRight: (result) => result.failed === null,
    },
  );

const duplicateCopies = ({ before, doc, mapping }: DuplicateCopiesOptions) => {
  const occurrences = blockIdOccurrences(doc);
  const repeated = repeatedIds(occurrences);
  const contested = Array.filter(occurrences, ({ blockId }) => HashSet.has(repeated, blockId));
  const back = mapping.invert();
  const preExisting = ({ pos, blockId }: Occurrence) => {
    const mapped = back.mapResult(pos, 1);

    return !mapped.deleted && before.nodeAt(mapped.pos)?.attrs[STORY_BLOCK_ID_ATTR] === blockId;
  };
  const [inserted, kept] = Array.partition(contested, preExisting);
  const held = HashSet.fromIterable(Array.map(kept, ({ blockId }) => blockId));
  const copies = Array.filterMap(inserted, ({ pos, blockId }) =>
    Option.map(
      Option.filter(Option.fromNullable(doc.nodeAt(pos)), () => HashSet.has(held, blockId)),
      (node) => ({ from: pos, to: pos + node.nodeSize }),
    ),
  );

  return Array.filter(
    copies,
    (copy) => !Array.some(copies, (other) => other.from < copy.from && copy.to <= other.to),
  );
};

const removesCopies = (scratch: Transform, copies: ReadonlyArray<Copy>) =>
  Array.every(Array.reverse(copies), (copy) => deletes(scratch, copy));

export const copiesRemovable = (options: DuplicateCopiesOptions) =>
  removesCopies(new Transform(options.doc), duplicateCopies(options));

export const dropDuplicatedBlocks = ({ before, scratch }: DropDuplicatedBlocksOptions) => {
  const copies = duplicateCopies({ before, doc: scratch.doc, mapping: scratch.mapping });

  return Option.liftPredicate(copies, () => removesCopies(scratch, copies));
};
