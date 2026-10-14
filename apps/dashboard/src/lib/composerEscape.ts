import { Extension } from "@tiptap/core";

export const COMPOSER_ESCAPE_EVENT = "composer-escape";

const FALLTHROUGH_PRIORITY = 1;

export const composerEscape = (onEscape?: () => boolean) =>
  Extension.create({
    name: "composerEscape",
    priority: FALLTHROUGH_PRIORITY,
    addKeyboardShortcuts() {
      return {
        Escape: ({ editor }) => {
          if (onEscape?.()) return true;

          editor.view.dom.dispatchEvent(new CustomEvent(COMPOSER_ESCAPE_EVENT, { bubbles: true }));

          return false;
        },
      };
    },
  });
