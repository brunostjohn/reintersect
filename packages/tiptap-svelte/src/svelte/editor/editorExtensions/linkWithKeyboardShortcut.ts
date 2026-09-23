import type { Editor } from "@tiptap/core";
import { Link } from "@tiptap/extension-link";

declare module "@tiptap/core" {
  interface Commands<ReturnType> {
    linkWithKeyboardShortcut: {
      createLinkFromSelection: () => ReturnType;
    };
  }
}

const selectedLinkHref = (editor: Editor) => {
  const { from, to, empty } = editor.state.selection;
  const linkMarkType = editor.state.schema.marks.link;

  if (empty || !linkMarkType) return null;

  let href: string | null = null;

  editor.state.doc.nodesBetween(from, to, (node) => {
    if (href || !node.isText) return;

    const linkMark = node.marks.find((mark) => mark.type === linkMarkType);
    const markHref = linkMark?.attrs.href;

    if (typeof markHref === "string") {
      href = markHref;
    }
  });

  return href;
};

export const linkWithKeyboardShortcut = Link.extend({
  addCommands() {
    return {
      ...(this.parent?.() ?? {}),
      createLinkFromSelection:
        () =>
        ({ editor, chain }) => {
          const { from, to, empty } = editor.state.selection;

          if (empty) return false;

          const selectedText = editor.state.doc.textBetween(from, to, " ").trim();
          const href =
            selectedLinkHref(editor) ?? (selectedText.startsWith("http") ? selectedText : "");

          return chain()
            .focus()
            .setLink({ href, target: "_blank" })
            .setTextSelection({ from, to })
            .run();
        },
    };
  },

  addKeyboardShortcuts() {
    return {
      ...(this.parent?.() ?? {}),
      "Mod-Shift-k": () => this.editor.commands.createLinkFromSelection(),
    };
  },
});
