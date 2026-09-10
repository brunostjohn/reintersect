import { Extension } from "@tiptap/core";

interface EditorIdOptions {
  editorId: string;
}

interface EditorIdStorage {
  id: string;
}

declare module "@tiptap/core" {
  interface Commands<ReturnType> {
    editorId: {
      getEditorId: () => () => string;
    };
  }

  interface Storage {
    editorId: EditorIdStorage;
  }
}

export const EditorIdExtension = Extension.create<EditorIdOptions, EditorIdStorage>({
  name: "editorId",
  addOptions() {
    return {
      editorId: "",
    };
  },
  addStorage() {
    return { id: this.options.editorId };
  },
  addCommands() {
    return {
      getEditorId: () => () => this.storage.id,
    };
  },
});
