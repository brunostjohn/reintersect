import { type Editor, Extension } from "@tiptap/core";

export interface EditorNavOptions {
  onEscapeStart?: () => void;
  onEscapeEnd?: () => void;
}

function isAtStartOfDocument(editor: Editor): boolean {
  const { state } = editor.view;
  return state.selection.empty && state.selection.$anchor.pos === 1;
}

function isAtEndOfDocument(editor: Editor): boolean {
  const { state } = editor.view;
  return state.selection.empty && state.selection.$anchor.pos === state.doc.content.size - 1;
}

export const EditorNavExtension = Extension.create<EditorNavOptions>({
  name: "editorNav",

  addOptions() {
    return {
      onEscapeStart: undefined,
      onEscapeEnd: undefined,
    };
  },

  addKeyboardShortcuts() {
    return {
      ArrowLeft: ({ editor }) => {
        if (!this.options.onEscapeStart) return false;

        if (isAtStartOfDocument(editor)) {
          this.options.onEscapeStart?.();
          return true;
        }
        return false;
      },
      ArrowUp: ({ editor }) => {
        if (!this.options.onEscapeStart) return false;

        if (isAtStartOfDocument(editor)) {
          this.options.onEscapeStart?.();
          return true;
        }
        return false;
      },
      ArrowDown: ({ editor }) => {
        if (!this.options.onEscapeEnd) return false;

        if (isAtEndOfDocument(editor)) {
          this.options.onEscapeEnd?.();
          return true;
        }
        return false;
      },
      ArrowRight: ({ editor }) => {
        if (!this.options.onEscapeEnd) return false;

        if (isAtEndOfDocument(editor)) {
          this.options.onEscapeEnd?.();
          return true;
        }
        return false;
      },
    };
  },
});
