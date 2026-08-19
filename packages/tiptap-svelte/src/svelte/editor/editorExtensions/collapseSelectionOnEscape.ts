import { Extension } from "@tiptap/core";
import { TextSelection } from "@tiptap/pm/state";

export const collapseSelectionOnEscape = Extension.create({
  name: "collapseSelectionOnEscape",
  addKeyboardShortcuts() {
    return {
      Escape: ({ editor }) => {
        const { from, to } = editor.state.selection;

        if (from === to) return false;

        editor.view.dispatch(
          editor.state.tr.setSelection(TextSelection.create(editor.state.doc, to)),
        );
        return true;
      },
    };
  },
});
