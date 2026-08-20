import { Extension } from "@tiptap/core";

export const agentShiftEnter = Extension.create({
  name: "agentShiftEnter",
  addKeyboardShortcuts: () => ({
    "Shift-Enter": ({ editor }) =>
      editor.commands.first(({ commands }) => [
        () => commands.splitListItem("listItem"),
        () => commands.newlineInCode(),
      ]),
  }),
});
