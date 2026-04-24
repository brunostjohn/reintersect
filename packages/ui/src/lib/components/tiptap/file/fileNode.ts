import type { Contexts } from "$lib/components/tiptap/context";
import { mergeAttributes, Node } from "@tiptap/core";
import FileNodeView from "$lib/components/tiptap/file/components/FileNodeView.svelte";
import SvelteNodeViewRenderer from "$lib/components/tiptap/SvelteNodeViewRenderer.svelte";

export interface SetFileOptions {
  id: string;
  title: string;
  type: string;
  size: number;
}

export interface ReplaceFileOptions {
  id: string;
  title: string;
  type: string;
  size: number;
}

export interface FileOptions {
  inline: boolean;
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  HTMLAttributes: Record<string, any>;
  contexts: Contexts;
}

declare module "@tiptap/core" {
  interface Commands<ReturnType> {
    file: {
      /**
       * Set a file node
       */
      // this is a fuck ass fix but its fine for now, god knows how this is typed
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      setFile: (options: SetFileOptions) => ReturnType;
    };
  }
}
export const File = Node.create<FileOptions>({
  name: "file",
  atom: true,
  group: () => "block",
  addOptions() {
    return {
      inline: true,
      HTMLAttributes: {},
      contexts: new Map(),
    };
  },
  addAttributes: () => ({
    size: {
      default: 0,
      parseHTML: (el: HTMLDivElement) => el.getAttribute("data-size"),
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      renderHTML: (attrs: Record<string, any>) => ({ "data-size": attrs.size }),
    },
    type: {
      default: null,
      parseHTML: (el: HTMLDivElement) => el.getAttribute("data-type"),
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      renderHTML: (attrs: Record<string, any>) => ({ "data-type": attrs.type }),
    },
    title: {
      default: "New File",
      parseHTML: (el: HTMLDivElement) => el.getAttribute("data-title"),
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      renderHTML: (attrs: Record<string, any>) => ({ "data-title": attrs.title }),
    },
    file: {
      default: null,
      parseHTML: (el: HTMLDivElement) => el.getAttribute("data-file"),
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      renderHTML: (attrs: Record<string, any>) => ({ "data-file": attrs.file }),
    },
    id: {
      default: null,
      parseHTML: (el: HTMLDivElement) => el.getAttribute("data-id"),
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      renderHTML: (attrs: Record<string, any>) => ({ "data-id": attrs.id }),
    },
  }),
  parseHTML: () => [
    {
      tag: "file",
    },
  ],
  renderHTML({ HTMLAttributes }: FileOptions["HTMLAttributes"]) {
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
    return SvelteNodeViewRenderer(FileNodeView, this.options.contexts);
  },
});
