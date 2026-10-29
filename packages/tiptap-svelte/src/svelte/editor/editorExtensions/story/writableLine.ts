import type { EditorView } from "@tiptap/pm/view";
import { TextSelection } from "@tiptap/pm/state";

export const openWritableLine = (
  view: Pick<EditorView, "state" | "dispatch" | "focus">,
  pos: number,
) => {
  const tr = view.state.tr.insert(pos, view.state.schema.nodes.paragraph.create());

  view.dispatch(tr.setSelection(TextSelection.create(tr.doc, pos + 1)).scrollIntoView());
  view.focus();

  return true;
};
