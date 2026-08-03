import { Extension } from "@tiptap/core";

export const ignoreCmdEnter = Extension.create({
  name: "ignoreCmdEnter",
  addKeyboardShortcuts() {
    return {
      "Meta-Enter": () => true,
      "Ctrl-Enter": () => true,
    };
  },
});
