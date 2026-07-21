import { mergeAttributes, Node } from "@tiptap/core";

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
  // biome-ignore lint/suspicious/noExplicitAny: any is used to match the type of the attributes
  HTMLAttributes: Record<string, any>;
}

declare module "@tiptap/core" {
  interface Commands<ReturnType> {
    file: {
      setFile: (options: SetFileOptions) => ReturnType;
    };
  }
}

export const File = Node.create<FileOptions>({
  name: "file",
  atom: true,
  draggable: true,
  group: () => "block",
  addOptions() {
    return {
      inline: true,
      HTMLAttributes: {},
    };
  },
  addAttributes: () => ({
    size: {
      default: 0,
      parseHTML: (el: HTMLDivElement) => Number(el.getAttribute("data-size") ?? 0),
      renderHTML: (attrs: Record<string, unknown>) => ({ "data-size": attrs.size }),
    },
    type: {
      default: null,
      parseHTML: (el: HTMLDivElement) => el.getAttribute("data-type"),
      renderHTML: (attrs: Record<string, unknown>) => ({ "data-type": attrs.type }),
    },
    title: {
      default: "New File",
      parseHTML: (el: HTMLDivElement) => el.getAttribute("data-title"),
      renderHTML: (attrs: Record<string, unknown>) => ({ "data-title": attrs.title }),
    },
    file: {
      default: null,
      parseHTML: (el: HTMLDivElement) => el.getAttribute("data-file"),
      renderHTML: (attrs: Record<string, unknown>) => ({ "data-file": attrs.file }),
    },
    id: {
      default: null,
      parseHTML: (el: HTMLDivElement) => el.getAttribute("data-id"),
      renderHTML: (attrs: Record<string, unknown>) => ({ "data-id": attrs.id }),
    },
  }),
  parseHTML: () => [
    {
      tag: "file",
    },
  ],
  renderHTML({ HTMLAttributes }: FileOptions["HTMLAttributes"]) {
    return ["file", mergeAttributes(this.options.HTMLAttributes, HTMLAttributes)];
  },
  addCommands() {
    return {
      setFile:
        (options) =>
        ({ commands }) =>
          commands.insertContent({
            type: this.name,
            attrs: options,
          }),
    };
  },
});
