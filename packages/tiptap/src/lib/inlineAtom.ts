import type { KeyboardShortcutCommand } from "@tiptap/core";
import { NodeSelection } from "@tiptap/pm/state";

export const inlineAtomBackspace =
  (name: string): KeyboardShortcutCommand =>
  ({ editor }) =>
    editor.commands.command(({ tr, state }) => {
      const { selection } = state;

      if (selection instanceof NodeSelection && selection.node.type.name === name) {
        tr.delete(selection.from, selection.to);
        return true;
      }
      if (!selection.empty) return false;

      const previous = selection.$anchor.nodeBefore;
      if (previous?.type.name !== name) return false;

      tr.setSelection(NodeSelection.create(state.doc, selection.from - previous.nodeSize));
      return true;
    });
