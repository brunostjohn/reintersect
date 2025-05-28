import { mergeAttributes, Node } from "@tiptap/core";
import SvelteNodeViewRenderer from "../SvelteNodeViewRenderer.svelte";
import FileNodeView from "./components/FileNodeView.svelte";

declare module "@tiptap/core" {
  interface Commands<ReturnType> {
    file: {
      /**
       * Set a file node
       */
      // this is a fuck ass fix but its fine for now, god knows how this is typed
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      setFile: (options: Record<string, any>) => ReturnType;
    };
  }
}

interface FileOptions {
  inline: boolean;
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  HTMLAttributes: Record<string, any>;
}

export const File = Node.create<FileOptions>({
  name: "file",
  content: "text*",
  marks: "",
  code: true,
  defining: true,
  group: () => "block",
  addOptions: () => ({
    inline: true,
    HTMLAttributes: {},
  }),
  addAttributes: () => ({
    file: {
      default: null,
      parseHTML: (el: HTMLDivElement) => {
        const fileDateString = (el as HTMLSpanElement).getAttribute("data-file");

        if (fileDateString) return JSON.parse(fileDateString);
        return {};
      },
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      renderHTML: ({ file }: Record<string, any>) => {
        const fileVal = file ? JSON.stringify(file) : "{}";

        return { "data-file": fileVal };
      },
    },
    title: {
      default: "New File",
      parseHTML: (el: HTMLDivElement) => el.getAttribute("data-title"),
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      renderHTML: (attrs: Record<string, any>) => ({ "data-title": attrs.title }),
    },
  }),
  parseHTML: () => [
    {
      tag: "file",
    },
  ],
  renderHTML({ HTMLAttributes }: { HTMLAttributes: Record<string, string> }) {
    return ["file", mergeAttributes(this.options.HTMLAttributes, HTMLAttributes), 0];
  },
  addCommands() {
    return {
      setFile:
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        (options: Record<string, any>) =>
          ({ commands }) =>
            commands.insertContent({
              type: this.name,
              attrs: options,
            }),
    };
  },
  addNodeView() {
    return SvelteNodeViewRenderer(FileNodeView);
  },
});
