import type { Node as ProseMirrorNode } from "@tiptap/pm/model";
import type { VideoAttrs } from "./attrs.ts";
import type { SetVideoPlaceholderAttrs, VideoPlaceholderOptions } from "./types.ts";
import { findChildren, mergeAttributes, Node } from "@tiptap/core";
import { Option } from "effect";

declare module "@tiptap/core" {
  interface Commands<ReturnType> {
    videoPlaceholder: {
      setVideoPlaceholder: (attrs: SetVideoPlaceholderAttrs) => ReturnType;
      replaceVideoPlaceholder: (id: string, attrs: VideoAttrs) => ReturnType;
      deleteVideoPlaceholder: (id: string) => ReturnType;
    };
  }
}

const VIDEO_PLACEHOLDER_NAME = "videoPlaceholder";

const findPlaceholder = (doc: ProseMirrorNode, id: string) =>
  Option.fromNullable(
    findChildren(
      doc,
      (node) => node.type.name === VIDEO_PLACEHOLDER_NAME && node.attrs.id === id,
    )[0],
  );

const nullableNumber = (value: string | null) => (value === null ? null : Number(value));

export const VideoPlaceholder = Node.create<VideoPlaceholderOptions>({
  name: VIDEO_PLACEHOLDER_NAME,
  atom: true,
  group: "block",

  addOptions: () => ({ HTMLAttributes: {} }),

  addAttributes: () => ({
    id: {
      default: null,
      parseHTML: (element) => element.getAttribute("data-id"),
      renderHTML: (attrs) => ({ "data-id": attrs.id }),
    },
    title: {
      default: "",
      parseHTML: (element) => element.getAttribute("data-title") ?? "",
      renderHTML: (attrs) => ({ "data-title": attrs.title }),
    },
    type: {
      default: "",
      parseHTML: (element) => element.getAttribute("data-mime-type") ?? "",
      renderHTML: (attrs) => ({ "data-mime-type": attrs.type }),
    },
    size: {
      default: 0,
      parseHTML: (element) => Number(element.getAttribute("data-size") ?? 0),
      renderHTML: (attrs) => ({ "data-size": attrs.size }),
    },
    durationMs: {
      default: null,
      parseHTML: (element) => nullableNumber(element.getAttribute("data-duration-ms")),
      renderHTML: (attrs) => ({ "data-duration-ms": attrs.durationMs }),
    },
    aspectRatio: {
      default: null,
      parseHTML: (element) => element.getAttribute("data-aspect-ratio"),
      renderHTML: (attrs) => ({ "data-aspect-ratio": attrs.aspectRatio }),
    },
    previewUrl: {
      default: "",
      parseHTML: () => "",
      renderHTML: () => ({}),
    },
  }),

  parseHTML: () => [{ tag: "video-placeholder" }],

  renderHTML({ HTMLAttributes }) {
    return ["video-placeholder", mergeAttributes(this.options.HTMLAttributes, HTMLAttributes)];
  },

  addCommands() {
    return {
      setVideoPlaceholder:
        (attrs) =>
        ({ commands }) =>
          commands.insertContent({ type: this.name, attrs }),

      replaceVideoPlaceholder:
        (id, attrs) =>
        ({ state, tr, dispatch }) =>
          Option.match(findPlaceholder(state.doc, id), {
            onNone: () => false,
            onSome: ({ node, pos }) => {
              const { video } = state.schema.nodes;
              if (!video) return false;

              if (dispatch) {
                tr.replaceWith(pos, pos + node.nodeSize, video.create(attrs));
                tr.setMeta("addToHistory", false);
              }

              return true;
            },
          }),

      deleteVideoPlaceholder:
        (id) =>
        ({ state, tr, dispatch }) =>
          Option.match(findPlaceholder(state.doc, id), {
            onNone: () => false,
            onSome: ({ node, pos }) => {
              if (dispatch) tr.delete(pos, pos + node.nodeSize);
              return true;
            },
          }),
    };
  },
});
