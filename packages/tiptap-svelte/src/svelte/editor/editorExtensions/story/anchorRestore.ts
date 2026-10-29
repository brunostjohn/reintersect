import type { Node } from "@tiptap/pm/model";
import type { EditorState, Transaction } from "@tiptap/pm/state";
import { STORY_ANCHOR_ID_ATTR } from "@reintersect/tiptap/isomorphic/story/attrs";
import { Mapping } from "@tiptap/pm/transform";
import { Array, Either, HashSet, Option, Predicate, pipe } from "effect";
import { isHiddenAnchor } from "./anchorPositions";
import { isYjsTransaction } from "./transactionOrigin";

interface LocatedAnchor {
  readonly node: Node;
  readonly pos: number;
}

interface DocumentWindow {
  readonly from: number;
  readonly to: number;
}

interface AnchorsWithinOptions {
  readonly parent: Node;
  readonly contentStart: number;
  readonly window: DocumentWindow;
}

interface ReinsertOptions {
  readonly state: EditorState;
  readonly missing: ReadonlyArray<LocatedAnchor>;
  readonly mapping: Mapping;
}

interface SlotOptions {
  readonly doc: Node;
  readonly start: number;
  readonly floor: number;
}

export interface RestoreRemovedAnchorsOptions {
  readonly transactions: ReadonlyArray<Transaction>;
  readonly oldState: EditorState;
  readonly newState: EditorState;
}

const anchorId = (node: Node) =>
  Option.liftPredicate(node.attrs[STORY_ANCHOR_ID_ATTR], Predicate.isString);

const childPositions = (parent: Node, contentStart: number) =>
  Array.zipWith(
    parent.children,
    Array.scan(parent.children, contentStart, (pos, child) => pos + child.nodeSize),
    (node, pos) => ({ node, pos }),
  );

const anchorsWithin = ({
  parent,
  contentStart,
  window,
}: AnchorsWithinOptions): ReadonlyArray<LocatedAnchor> =>
  Array.flatMap(childPositions(parent, contentStart), ({ node, pos }) => {
    if (pos >= window.to || pos + node.nodeSize <= window.from) return [];

    return isHiddenAnchor(node)
      ? [{ node, pos }]
      : anchorsWithin({ parent: node, contentStart: pos + 1, window });
  });

const changedWindows = (before: Node, after: Node) =>
  pipe(
    Option.fromNullable(before.content.findDiffStart(after.content)),
    Option.flatMap((start) =>
      Option.map(Option.fromNullable(before.content.findDiffEnd(after.content)), ({ a, b }) => ({
        before: { from: Math.min(start, a), to: Math.max(start, a) },
        after: { from: Math.min(start, b), to: Math.max(start, b) },
      })),
    ),
  );

const holdsAnchorBetween = (doc: Node, window: DocumentWindow) =>
  window.from < window.to &&
  Array.isNonEmptyReadonlyArray(anchorsWithin({ parent: doc, contentStart: 0, window }));

const topLevelSlot = ({ doc, start, floor }: SlotOptions) => {
  const $start = doc.resolve(start);
  const titleEnd = doc.firstChild?.nodeSize ?? 0;

  if ($start.depth === 0) return Math.max(start, titleEnd);

  const before = $start.before(1);
  const after = $start.after(1);
  const keepsLaterAnchors = holdsAnchorBetween(doc, { from: start, to: after });
  const passesEarlierAnchors =
    before < Math.max(floor, titleEnd) || holdsAnchorBetween(doc, { from: before, to: start });

  return keepsLaterAnchors && !passesEarlierAnchors ? before : after;
};

const restoredSlot = (anchor: Node, options: SlotOptions) => {
  const $start = options.doc.resolve(options.start);

  if ($start.parent.canReplaceWith($start.index(), $start.index(), anchor.type)) {
    return { pos: options.start, node: anchor, end: options.start + anchor.nodeSize };
  }

  const pos = topLevelSlot(options);

  return anchor.isBlock
    ? { pos, node: anchor, end: pos + anchor.nodeSize }
    : {
        pos,
        node: options.doc.type.schema.nodes.paragraph.create(null, anchor),
        end: pos + 1 + anchor.nodeSize,
      };
};

const reinsert = ({ state, missing, mapping }: ReinsertOptions) =>
  Array.reduce(missing, { tr: state.tr, floor: 0 }, (restored, anchor) =>
    Either.getOrElse(
      Either.try(() => {
        const { tr, floor } = restored;
        const start = Math.max(tr.mapping.map(mapping.map(anchor.pos, -1)), floor);
        const slot = restoredSlot(anchor.node, { doc: tr.doc, start, floor });

        return { tr: tr.insert(slot.pos, slot.node), floor: slot.end };
      }),
      () => restored,
    ),
  ).tr;

export const restoreRemovedAnchors = ({
  transactions,
  oldState,
  newState,
}: RestoreRemovedAnchorsOptions) => {
  if (Array.every(transactions, (tr) => !tr.docChanged)) return null;
  if (Array.some(transactions, isYjsTransaction)) return null;

  return pipe(
    changedWindows(oldState.doc, newState.doc),
    Option.flatMap(({ before, after }) => {
      const kept = HashSet.fromIterable(
        Array.filterMap(
          anchorsWithin({ parent: newState.doc, contentStart: 0, window: after }),
          ({ node }) => anchorId(node),
        ),
      );
      const missing = Array.filter(
        anchorsWithin({ parent: oldState.doc, contentStart: 0, window: before }),
        ({ node }) => Option.exists(anchorId(node), (id) => !HashSet.has(kept, id)),
      );

      return Option.liftPredicate(missing, Array.isNonEmptyReadonlyArray);
    }),
    Option.map((missing) =>
      reinsert({
        state: newState,
        missing,
        mapping: new Mapping(Array.flatMap(transactions, (tr) => tr.mapping.maps)),
      }),
    ),
    Option.filter((tr) => tr.docChanged),
    Option.getOrNull,
  );
};
