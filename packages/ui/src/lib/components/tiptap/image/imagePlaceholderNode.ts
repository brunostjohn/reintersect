import type { Contexts } from "$lib/components/tiptap/context";
import { mergeAttributes, Node } from "@tiptap/core";
import SvelteNodeViewRenderer from "$lib/components/tiptap/SvelteNodeViewRenderer.svelte";
import ImagePlaceholderNodeView from "./components/ImagePlaceholderNodeView.svelte";

interface SetImagePlaceholderAttrs {
  id: string;
  title: string;
  type: string;
  size: number;
  previewUrl: string;
  blurhash?: string | null;
  width?: number | null;
  height?: number | null;
}

declare module "@tiptap/core" {
  interface Commands<ReturnType> {
    imagePlaceholder: {
      setImagePlaceholder: (options: SetImagePlaceholderAttrs) => ReturnType;
      deleteImagePlaceholder: (id: string) => ReturnType;
    };
  }
}

export interface ImagePlaceholderOptions {
  inline: boolean;
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  HTMLAttributes: Record<string, any>;
  contexts: Contexts;
}

export const ImagePlaceholder = Node.create<ImagePlaceholderOptions>({
  name: "imagePlaceholder",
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
        default: "",
        parseHTML: (el: HTMLDivElement) => el.getAttribute("data-title") ?? "",
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        renderHTML: (attrs: Record<string, any>) => ({ "data-title": attrs.title }),
      },
      type: {
        default: "",
        parseHTML: (el: HTMLDivElement) => el.getAttribute("data-type") ?? "",
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        renderHTML: (attrs: Record<string, any>) => ({ "data-type": attrs.type }),
      },
      size: {
        default: 0,
        parseHTML: (el: HTMLDivElement) => Number(el.getAttribute("data-size") ?? 0),
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        renderHTML: (attrs: Record<string, any>) => ({ "data-size": attrs.size }),
      },
      previewUrl: {
        default: "",
        // Blob URLs are tied to the document/runtime and never round-trip through HTML.
        parseHTML: () => "",
        renderHTML: () => ({}),
      },
      blurhash: {
        default: null,
        parseHTML: (el: HTMLDivElement) => el.getAttribute("data-blurhash") ?? null,
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        renderHTML: (attrs: Record<string, any>) => ({ "data-blurhash": attrs.blurhash }),
      },
      width: {
        default: null,
        parseHTML: (el: HTMLDivElement) => el.getAttribute("data-width") ?? null,
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        renderHTML: (attrs: Record<string, any>) => ({ "data-width": attrs.width }),
      },
      height: {
        default: null,
        parseHTML: (el: HTMLDivElement) => el.getAttribute("data-height") ?? null,
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        renderHTML: (attrs: Record<string, any>) => ({ "data-height": attrs.height }),
      },
    };
  },
  parseHTML() {
    return [{ tag: "image-placeholder" }];
  },
  renderHTML({ HTMLAttributes }: Pick<ImagePlaceholderOptions, "HTMLAttributes">) {
    return ["image-placeholder", mergeAttributes(this.options.HTMLAttributes, HTMLAttributes), 0];
  },
  addCommands() {
    return {
      setImagePlaceholder:
        (attrs: SetImagePlaceholderAttrs) =>
        ({ commands }) =>
          commands.insertContent({
            type: this.name,
            attrs,
          }),
      deleteImagePlaceholder:
        (id: string) =>
        ({ state, dispatch }) => {
          let from: number | null = null;
          state.doc.descendants((node, pos) => {
            if (node.type.name === "imagePlaceholder" && node.attrs.id === id) {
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
    return SvelteNodeViewRenderer(ImagePlaceholderNodeView, this.options.contexts);
  },
});
