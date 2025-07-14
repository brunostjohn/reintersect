import { Extension } from "@tiptap/core";

declare module "@tiptap/core" {
  interface Commands<ReturnType> {
    editorId: {
      getEditorId: () => ReturnType;
    };
  }
}

export const EditorIdExtension = Extension.create({
  name: "editorId",
  addOptions() {
    return {
      editorId: "",
    };
  },
  addCommands() {
    return {
      getEditorId: () => () => {
        return this.options.editorId;
      },
    };
  },
});
