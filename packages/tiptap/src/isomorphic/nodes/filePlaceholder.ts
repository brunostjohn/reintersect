import { mergeAttributes, Node } from "@tiptap/core";

export interface SetFilePlaceholderAttrs {
  id: string;
  title: string;
  type: string;
  size: number;
}

export interface ReplaceFilePlaceholderAttrs {
  id: string;
  title: string;
  size: number;
  type: string;
  pages?: number;
  preview?: string;
}

export interface FilePlaceholderOptions {
  inline: boolean;
  HTMLAttributes: Record<string, unknown>;
}

declare module "@tiptap/core" {
  interface Commands<ReturnType> {
    filePlaceholder: {
      setFilePlaceholder: (options: SetFilePlaceholderAttrs) => ReturnType;
      replaceFilePlaceholder: (id: string, fileAttrs: ReplaceFilePlaceholderAttrs) => ReturnType;
      deleteFilePlaceholder: (id: string) => ReturnType;
    };
  }
}

export const FilePlaceholder = Node.create<FilePlaceholderOptions>({
  name: "filePlaceholder",
  atom: true,
  group: () => "block",
  addOptions() {
    return {
      inline: true,
      HTMLAttributes: {},
    };
  },
  addAttributes() {
    return {
      id: {
        default: null,
        parseHTML: (el: HTMLDivElement) => el.getAttribute("data-id") ?? null,
        renderHTML: (attrs: Record<string, unknown>) => ({ "data-id": attrs.id }),
      },
      title: {
        default: "New File",
        parseHTML: (el: HTMLDivElement) => el.getAttribute("data-title") ?? "New File",
        renderHTML: (attrs: Record<string, unknown>) => ({ "data-title": attrs.title }),
      },
      type: {
        default: "",
        parseHTML: (el: HTMLDivElement) => el.getAttribute("data-type") ?? null,
        renderHTML: (attrs: Record<string, unknown>) => ({ "data-type": attrs.type }),
      },
      size: {
        default: 0,
        parseHTML: (el: HTMLDivElement) => Number(el.getAttribute("data-size") ?? 0),
        renderHTML: (attrs: Record<string, unknown>) => ({ "data-size": attrs.size }),
      },
    };
  },
  parseHTML() {
    return [{ tag: "file-placeholder" }];
  },
  renderHTML({ HTMLAttributes }: Pick<FilePlaceholderOptions, "HTMLAttributes">) {
    return ["file-placeholder", mergeAttributes(this.options.HTMLAttributes, HTMLAttributes)];
  },
  addCommands() {
    return {
      setFilePlaceholder:
        (attrs) =>
        ({ commands }) =>
          commands.insertContent({
            type: this.name,
            attrs,
          }),
      replaceFilePlaceholder:
        (id, fileAttrs) =>
        ({ state, dispatch }) => {
          let from: number | null = null;
          state.doc.descendants((node, pos) => {
            if (node.type.name === "filePlaceholder" && node.attrs.id === id) {
              from = pos;
              return false;
            }
          });
          if (from === null) return false;
          const to = from + 1;
          const fileNode = state.schema.nodes.file.create({
            id: fileAttrs.id,
            title: fileAttrs.title,
            size: fileAttrs.size,
            type: fileAttrs.type,
            pages: fileAttrs.pages ?? null,
            preview: fileAttrs.preview ?? null,
          });
          const tr = state.tr.replaceWith(from, to, fileNode).setMeta("addToHistory", false);
          if (dispatch) dispatch(tr);
          return true;
        },
      deleteFilePlaceholder:
        (id) =>
        ({ state, dispatch }) => {
          let from: number | null = null;
          state.doc.descendants((node, pos) => {
            if (node.type.name === "filePlaceholder" && node.attrs.id === id) {
              from = pos;
              return false;
            }
          });
          if (from === null) return false;
          const to = from + 1;
          const tr = state.tr.delete(from, to);
          if (dispatch) dispatch(tr);
          return true;
        },
    };
  },
});
