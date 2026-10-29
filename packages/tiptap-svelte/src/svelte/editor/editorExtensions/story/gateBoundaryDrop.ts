import type { Slice } from "@tiptap/pm/model";
import type { EditorView } from "@tiptap/pm/view";
import { TextSelection } from "@tiptap/pm/state";
import { dropPoint } from "@tiptap/pm/transform";
import { notifyPrivateTextStays } from "./gateBoundaryContext";
import { BoundaryPlacement, boundaryPlacement } from "./gateBoundaryPaste";

export interface BoundaryDrop {
  readonly slice: Slice;
  readonly at: number;
}

export const dropAcrossBoundary = (view: EditorView, { slice, at }: BoundaryDrop) => {
  const { state } = view;
  const pos = dropPoint(state.doc, at, slice) ?? at;

  return BoundaryPlacement.$match(boundaryPlacement(state.doc.resolve(pos), slice), {
    Native: () => false,
    Refused: () => {
      notifyPrivateTextStays();

      return true;
    },
    Gated: ({ slice: gated }) => {
      const tr = state.tr.replaceRange(pos, pos, gated);
      const end = tr.mapping.map(pos, 1);

      view.dispatch(
        tr
          .setSelection(TextSelection.between(tr.doc.resolve(pos), tr.doc.resolve(end)))
          .setMeta("uiEvent", "drop")
          .scrollIntoView(),
      );

      return true;
    },
  });
};
