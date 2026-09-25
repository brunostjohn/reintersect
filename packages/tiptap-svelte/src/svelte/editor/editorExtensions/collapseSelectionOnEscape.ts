import { Extension } from "@tiptap/core";
import { TextSelection } from "@tiptap/pm/state";
import { getDocStatus } from "#svelte/editor/docStatus.ts";

interface CollapseSelectionOptions {
  onEmptyEscape?: () => boolean;
}

export const collapseSelectionOnEscape = Extension.create<CollapseSelectionOptions>({
  name: "collapseSelectionOnEscape",
  addOptions() {
    return { onEmptyEscape: undefined };
  },
  addKeyboardShortcuts() {
    return {
      Escape: ({ editor }) => {
        if (getDocStatus(editor.state.doc).isEmpty && this.options.onEmptyEscape?.()) return true;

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
