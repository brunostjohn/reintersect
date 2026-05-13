import { mergeAttributes, Node } from "@tiptap/core";

export interface SetImagePlaceholderAttrs {
  id: string;
  title: string;
  type: string;
  size: number;
  previewUrl: string;
  blurhash?: string | null;
  width?: number | null;
  height?: number | null;
}

export interface ImagePlaceholderOptions {
  inline: boolean;
  HTMLAttributes: Record<string, unknown>;
}

declare module "@tiptap/core" {
  interface Commands<ReturnType> {
    imagePlaceholder: {
      setImagePlaceholder: (options: SetImagePlaceholderAttrs) => ReturnType;
      deleteImagePlaceholder: (id: string) => ReturnType;
    };
  }
}

export const ImagePlaceholder = Node.create<ImagePlaceholderOptions>({
  name: "imagePlaceholder",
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
        default: "",
        parseHTML: (el: HTMLDivElement) => el.getAttribute("data-title") ?? "",
        renderHTML: (attrs: Record<string, unknown>) => ({ "data-title": attrs.title }),
      },
      type: {
        default: "",
        parseHTML: (el: HTMLDivElement) => el.getAttribute("data-type") ?? "",
        renderHTML: (attrs: Record<string, unknown>) => ({ "data-type": attrs.type }),
      },
      size: {
        default: 0,
        parseHTML: (el: HTMLDivElement) => Number(el.getAttribute("data-size") ?? 0),
        renderHTML: (attrs: Record<string, unknown>) => ({ "data-size": attrs.size }),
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
        renderHTML: (attrs: Record<string, unknown>) => ({ "data-blurhash": attrs.blurhash }),
      },
      width: {
        default: null,
        parseHTML: (el: HTMLDivElement) => el.getAttribute("data-width") ?? null,
        renderHTML: (attrs: Record<string, unknown>) => ({ "data-width": attrs.width }),
      },
      height: {
        default: null,
        parseHTML: (el: HTMLDivElement) => el.getAttribute("data-height") ?? null,
        renderHTML: (attrs: Record<string, unknown>) => ({ "data-height": attrs.height }),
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
        (attrs) =>
        ({ commands }) =>
          commands.insertContent({
            type: this.name,
            attrs,
          }),
      deleteImagePlaceholder:
        (id) =>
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
});
