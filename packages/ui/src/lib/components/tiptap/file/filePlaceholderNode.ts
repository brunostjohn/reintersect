import type { Contexts } from "$lib/components/tiptap/context";
import { mergeAttributes, Node } from "@tiptap/core";
import SvelteNodeViewRenderer from "$lib/components/tiptap/SvelteNodeViewRenderer.svelte";
import FilePlaceholderNodeView from "./components/FilePlaceholderNodeView.svelte";

interface SetFilePlaceholderAttrs {
  id: string;
  title: string;
  type: string;
  size: number;
}

interface ReplaceFilePlaceholderAttrs {
  id: string;
  title: string;
  size: number;
  type: string;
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

export interface FilePlaceholderOptions {
  inline: boolean;
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  HTMLAttributes: Record<string, any>;
  contexts: Contexts;
}

export const FilePlaceholder = Node.create<FilePlaceholderOptions>({
  name: "filePlaceholder",
  atom: true,
  group: () => "block",
  addOptions() {
    return {
      inline: true,
      HTMLAttributes: {},
      contexts: new Map(),
    };
  },
  addAttributes() {
    return {
      id: {
        default: null,
        parseHTML: (el: HTMLDivElement) => el.getAttribute("data-id") ?? null,
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        renderHTML: (attrs: Record<string, any>) => ({ "data-id": attrs.id }),
      },
      title: {
        default: "New File",
        parseHTML: (el: HTMLDivElement) => el.getAttribute("data-title") ?? "New File",
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        renderHTML: (attrs: Record<string, any>) => ({ "data-title": attrs.title }),
      },
      type: {
        default: "",
        parseHTML: (el: HTMLDivElement) => el.getAttribute("data-type") ?? null,
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        renderHTML: (attrs: Record<string, any>) => ({ "data-type": attrs.type }),
      },
      size: {
        default: 0,
        parseHTML: (el: HTMLDivElement) => Number(el.getAttribute("data-size") ?? 0),
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        renderHTML: (attrs: Record<string, any>) => ({ "data-size": attrs.size }),
      },
    };
  },
  parseHTML() {
    return [{ tag: "file-placeholder" }];
  },
  renderHTML({ HTMLAttributes }: Pick<FilePlaceholderOptions, "HTMLAttributes">) {
    return ["file-placeholder", mergeAttributes(this.options.HTMLAttributes, HTMLAttributes), 0];
  },
  addCommands() {
    return {
      setFilePlaceholder:
        (attrs: SetFilePlaceholderAttrs) =>
        ({ commands }) =>
          commands.insertContent({
            type: this.name,
            attrs,
          }),
      replaceFilePlaceholder:
        (id: string, fileAttrs: ReplaceFilePlaceholderAttrs) =>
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
          });
          const tr = state.tr.replaceWith(from, to, fileNode);
          if (dispatch) dispatch(tr);
          return true;
        },
      deleteFilePlaceholder:
        (id: string) =>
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
  addNodeView() {
    return SvelteNodeViewRenderer(FilePlaceholderNodeView, this.options.contexts);
  },
});
