import type { ResolvedPos } from "@tiptap/pm/model";
import type { EditorView } from "@tiptap/pm/view";
import type { Direction } from "./types";
import { GapCursor } from "@tiptap/pm/gapcursor";
import { Selection, TextSelection } from "@tiptap/pm/state";
import { StepMap } from "@tiptap/pm/transform";
import { Option, pipe } from "effect";
import {
  adjacentNode,
  documentEdge,
  graphemeLength,
  settleCaret,
  skipAnchors,
} from "./anchorPositions";

type HorizontalSide = "left" | "right";

interface CaretMoveOptions {
  readonly view: EditorView;
  readonly start: number;
  readonly dir: Direction;
}

const isRightToLeft = (view: EditorView, pos: number) => {
  const { node } = view.domAtPos(pos);
  const element = node instanceof Element ? node : node.parentElement;

  return element !== null && getComputedStyle(element).direction === "rtl";
};

const validGapCursor = ($pos: ResolvedPos) =>
  Option.liftPredicate(
    new GapCursor($pos).map($pos.doc, StepMap.empty),
    (selection) => selection instanceof GapCursor,
  );

const select = (view: EditorView, selection: Selection) => {
  view.dispatch(view.state.tr.setSelection(selection).scrollIntoView());

  return true;
};

const stepOverText = ({ view, start, dir }: CaretMoveOptions) => {
  const { doc, selection } = view.state;
  const stepped = start + dir * graphemeLength(doc.resolve(start), dir);
  const target = skipAnchors(doc.resolve(stepped), dir);

  if (start === selection.head && target === stepped) return false;

  return select(view, TextSelection.create(doc, target));
};

const crossHiddenBlocks = ({ view, start, dir }: CaretMoveOptions) => {
  const { doc } = view.state;
  const beyond = pipe(
    documentEdge({ $pos: doc.resolve(start), dir, crossIsolating: true }),
    Option.flatMap((edge) =>
      Option.liftPredicate(skipAnchors(doc.resolve(edge), dir), (pos) => pos !== edge),
    ),
  );

  return Option.match(beyond, {
    onNone: () => settleCaret(view, start),
    onSome: (pos) =>
      pipe(
        Option.fromNullable(Selection.findFrom(doc.resolve(pos), dir)),
        Option.match({ onNone: () => true, onSome: (target) => select(view, target) }),
      ),
  });
};

export const moveGapCursor = (view: EditorView, dir: Direction) => {
  const { doc, selection } = view.state;

  if (!(selection instanceof GapCursor)) return false;

  const $target = doc.resolve(skipAnchors(selection.$head, dir));

  if ($target.pos === selection.head) return false;

  return Option.match(validGapCursor($target), {
    onNone: () => select(view, Selection.near($target, dir)),
    onSome: (gap) => {
      view.dispatch(view.state.tr.setSelection(gap));

      return false;
    },
  });
};

export const moveHorizontally = (view: EditorView, side: HorizontalSide) => {
  const { doc, selection } = view.state;
  const towardRight = side === "right";
  const dir = towardRight === isRightToLeft(view, selection.head) ? -1 : 1;

  if (selection instanceof GapCursor) return moveGapCursor(view, dir);
  if (!(selection instanceof TextSelection && selection.empty)) return false;

  const start = skipAnchors(selection.$head, dir);
  const next = adjacentNode(doc.resolve(start), dir);

  if (next?.isText) return stepOverText({ view, start, dir });
  if (next !== null) return settleCaret(view, start);

  return crossHiddenBlocks({ view, start, dir });
};
