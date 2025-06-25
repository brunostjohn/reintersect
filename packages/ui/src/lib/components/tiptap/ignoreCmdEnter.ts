import { Extension } from "@tiptap/core";

export const ignoreCmdEnter = Extension.create({
  addKeyboardShortcuts() {
    return {
      "Meta-Enter": () => true,
    };
  },
});
