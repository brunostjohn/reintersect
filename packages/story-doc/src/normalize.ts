import type { AnchorEntry, CollectedAnchor } from "./types.ts";
import { STORY_BLOCK_ID_ATTR } from "@reintersect/tiptap/isomorphic/story/attrs";
import { Fragment, type Node, type Schema as ProseMirrorSchema, Slice } from "@tiptap/pm/model";
import { AttrStep } from "@tiptap/pm/transform";
import { Array, Either, Equivalence, HashSet, Option, Predicate, pipe, Schema } from "effect";
import { anchorNode, childPositions, collectAnchors, type LocatedNode } from "./anchors.ts";
import { restoreAnchors } from "./restore.ts";

export const NormalizeRejectionReasonSchema = Schema.Literal("invalidStructure", "anchorOrder");

export type NormalizeRejectionReason = typeof NormalizeRejectionReasonSchema.Type;

export class NormalizeRejection extends Schema.TaggedError<NormalizeRejection>()(
  "NormalizeRejection",
  { reason: NormalizeRejectionReasonSchema },
) {}

export interface KnownAnchors {
  readonly anchors: ReadonlyMap<string, Pick<AnchorEntry, "kind">>;
}

export interface NormalizeViewOptions {
  readonly base: Node;
  readonly next: Node;
  readonly projection: KnownAnchors;
  readonly schema: ProseMirrorSchema;
}

interface AnchorEdit {
  readonly pos: number;
  readonly replacement: Fragment;
}

const sameAnchorIds = Array.getEquivalence(Equivalence.strict<string | null>());

const anchorIds = (doc: Node) => Array.map(collectAnchors(doc), ({ id }) => id);

const stripEdit = ({ pos }: CollectedAnchor) => ({ pos, replacement: Fragment.empty });

const anchorEdits = ({ next, projection, schema }: Omit<NormalizeViewOptions, "base">) =>
  pipe(
    collectAnchors(next),
    Array.mapAccum(HashSet.empty<string>(), (kept, anchor) =>
      pipe(
        Option.fromNullable(anchor.id),
        Option.filter(
          (id) => !HashSet.has(kept, id) && projection.anchors.get(id)?.kind === anchor.kind,
        ),
        Option.match({
          onNone: () => [kept, Option.some(stripEdit(anchor))] as const,
          onSome: (id) => {
            const canonical = anchorNode(schema, { kind: anchor.kind, id });

            return [
              HashSet.add(kept, id),
              Option.liftPredicate(
                { pos: anchor.pos, replacement: Fragment.from(canonical) },
                () => !next.nodeAt(anchor.pos)?.eq(canonical),
              ),
            ] as const;
          },
        }),
      ),
    ),
    ([, edits]) => Array.getSomes(edits),
  );

const applyAnchorEdits = (doc: Node, edits: ReadonlyArray<AnchorEdit>) =>
  Either.try(() =>
    Array.reduceRight(edits, doc, (current, { pos, replacement }) =>
      current.replace(pos, pos + 1, new Slice(replacement, 0, 0)),
    ),
  );

const locatedNodes = (parent: LocatedNode): ReadonlyArray<LocatedNode> =>
  Array.flatMap(childPositions(parent.node, parent.pos + 1), (child) => [
    child,
    ...locatedNodes(child),
  ]);

const clearDuplicateBlockIds = (doc: Node) =>
  pipe(
    locatedNodes({ node: doc, pos: -1 }),
    Array.filterMap(({ node, pos }) =>
      Option.map(
        Option.liftPredicate(node.attrs[STORY_BLOCK_ID_ATTR], Predicate.isString),
        (blockId) => ({ blockId, pos }),
      ),
    ),
    Array.mapAccum(
      HashSet.empty<string>(),
      (seen, { blockId, pos }) =>
        [
          HashSet.add(seen, blockId),
          Option.liftPredicate(pos, () => HashSet.has(seen, blockId)),
        ] as const,
    ),
    ([, duplicates]) => Array.getSomes(duplicates),
    Array.reduce(
      doc,
      (current, pos) => new AttrStep(pos, STORY_BLOCK_ID_ATTR, null).apply(current).doc ?? current,
    ),
  );

const REPINNED_ANCHORS: ReadonlyArray<(anchor: CollectedAnchor) => boolean> = [
  ({ kind }) => kind === "block",
  () => true,
];

const withoutAnchors = (doc: Node, repinned: (anchor: CollectedAnchor) => boolean) =>
  Array.reduceRight(Array.filter(collectAnchors(doc), repinned), doc, (current, { pos }) =>
    Either.getOrElse(
      Either.try(() => current.replace(pos, pos + 1, Slice.empty)),
      () => current,
    ),
  );

export const normalizeView = ({ base, next, projection, schema }: NormalizeViewOptions) => {
  const inBaseOrder = (doc: Node) => sameAnchorIds(anchorIds(doc), anchorIds(base));

  return pipe(
    Either.try(() => next.check()),
    Either.flatMap(() => applyAnchorEdits(next, anchorEdits({ next, projection, schema }))),
    Either.mapLeft(() => new NormalizeRejection({ reason: "invalidStructure" })),
    Either.map(clearDuplicateBlockIds),
    Either.map((canonical) =>
      Array.reduce(
        REPINNED_ANCHORS,
        restoreAnchors({ base, next: canonical, schema }),
        (restored, repinned) =>
          inBaseOrder(restored)
            ? restored
            : restoreAnchors({ base, next: withoutAnchors(canonical, repinned), schema }),
      ),
    ),
    Either.filterOrLeft(inBaseOrder, () => new NormalizeRejection({ reason: "anchorOrder" })),
  );
};
