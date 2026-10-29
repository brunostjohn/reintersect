import type { Node, ResolvedPos } from "@tiptap/pm/model";
import type { EditorView } from "@tiptap/pm/view";
import type { Direction } from "./types";
import { STORY_NODE } from "@reintersect/tiptap/isomorphic/story/attrs";
import { TextSelection } from "@tiptap/pm/state";
import { Array, Option, pipe } from "effect";

interface DocumentEdgeOptions {
  readonly $pos: ResolvedPos;
  readonly dir: Direction;
  readonly crossIsolating: boolean;
}

const ANCHOR_NODE_TYPES: ReadonlyArray<string> = [STORY_NODE.hiddenBlock, STORY_NODE.hiddenInline];

const graphemes = new Intl.Segmenter(undefined, { granularity: "grapheme" });

export const isHiddenAnchor = (node: Node) => ANCHOR_NODE_TYPES.includes(node.type.name);

export const adjacentNode = ($pos: ResolvedPos, dir: Direction) =>
  dir > 0 ? $pos.nodeAfter : $pos.nodeBefore;

export const skipAnchors = ($pos: ResolvedPos, dir: Direction): number => {
  const node = adjacentNode($pos, dir);

  return node !== null && isHiddenAnchor(node)
    ? skipAnchors($pos.doc.resolve($pos.pos + dir * node.nodeSize), dir)
    : $pos.pos;
};

export const graphemeLength = ($pos: ResolvedPos, dir: Direction) => {
  const child =
    dir > 0
      ? $pos.parent.childAfter($pos.parentOffset)
      : $pos.parent.childBefore($pos.parentOffset);
  const offset = $pos.parentOffset - child.offset;
  const segments = graphemes.segment(child.node?.text ?? "");

  return pipe(
    Option.fromNullable(segments.containing(dir > 0 ? offset : offset - 1)),
    Option.match({
      onNone: () => 1,
      onSome: ({ index, segment }) => (dir > 0 ? index + segment.length - offset : offset - index),
    }),
  );
};

export const documentEdge = ({ $pos, dir, crossIsolating }: DocumentEdgeOptions) => {
  const atParentEdge =
    $pos.parentOffset === (dir > 0 ? $pos.parent.content.size : 0) &&
    (crossIsolating || !$pos.parent.type.spec.isolating);
  const atAncestorEdges = Array.every(
    Array.drop(
      Array.makeBy($pos.depth, (depth) => depth),
      1,
    ),
    (depth) =>
      (crossIsolating || !$pos.node(depth).type.spec.isolating) &&
      $pos.index(depth) === (dir > 0 ? $pos.node(depth).childCount - 1 : 0),
  );

  return pipe(
    Option.liftPredicate($pos, ({ depth }) => depth > 0 && atParentEdge && atAncestorEdges),
    Option.map((edge) => (dir > 0 ? edge.after(1) : edge.before(1))),
  );
};

export const settleCaret = (view: EditorView, pos: number) => {
  const { state } = view;

  if (pos !== state.selection.head) {
    view.dispatch(state.tr.setSelection(TextSelection.create(state.doc, pos)));
  }

  return false;
};
