import { Extension } from "@tiptap/core";

export const shiftEnter = Extension.create({
  addKeyboardShortcuts: () => ({
    "Shift-Enter": ({ editor }) => {
      editor.commands.first(({ commands }) => [
        () => commands.newlineInCode(),
        () => commands.createParagraphNear(),
        () => commands.liftEmptyBlock(),
        () => commands.splitBlock(),
      ]);

      return true;
    },
  }),
});
