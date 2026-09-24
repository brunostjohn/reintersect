import type { Transaction } from "@tiptap/pm/state";
import { Selection, TextSelection } from "@tiptap/pm/state";

export const selectAfterBlock = (tr: Transaction, to: number) => {
  const position = tr.doc.resolve(to);
  const after = Selection.findFrom(position, 1, true);
  if (after) {
    tr.setSelection(after);
    return;
  }

  const { defaultType } = position.parent.contentMatchAt(position.index());
  const textBlock = defaultType?.isTextblock ? defaultType.createAndFill() : null;
  if (!textBlock) return;

  tr.insert(to, textBlock);
  tr.setSelection(TextSelection.create(tr.doc, to + 1));
};
