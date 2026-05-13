import { Extension } from "@tiptap/core";

declare module "@tiptap/core" {
  interface Commands<ReturnType> {
    editorId: {
      getEditorId: () => () => string;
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
      getEditorId: () => () => this.options.editorId,
    };
  },
});
