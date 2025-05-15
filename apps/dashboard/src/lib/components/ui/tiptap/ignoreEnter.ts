import { Extension } from "@tiptap/core";

export const ignoreEnter = Extension.create({
  addKeyboardShortcuts() {
    return {
      Enter: () => true,
    };
  },
});
