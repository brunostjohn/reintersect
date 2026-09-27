import type { VideoAttrs } from "./attrs.ts";
import type { VideoOptions } from "./types.ts";
import { Option, Schema } from "effect";
import { createNodeBase } from "#lib/node.ts";
import { VideoAttrsSchema, videoText } from "./attrs.ts";

declare module "@tiptap/core" {
  interface Commands<ReturnType> {
    video: {
      setVideo: (attrs: VideoAttrs) => ReturnType;
    };
  }
}

const VideoHtmlAttrsSchema = Schema.Struct({
  ...VideoAttrsSchema.fields,
  size: Schema.compose(Schema.NumberFromString, VideoAttrsSchema.fields.size),
  durationMs: Schema.NullOr(
    Schema.compose(Schema.NumberFromString, VideoAttrsSchema.fields.durationMs.members[0]),
  ),
});

const decodedVideoText = (attrs: unknown) =>
  Option.match(Schema.decodeUnknownOption(VideoAttrsSchema)(attrs), {
    onNone: () => "",
    onSome: videoText,
  });

const schemaOwnedAttribute = { default: null, rendered: false, parseHTML: () => null };

export const Video = createNodeBase<VideoOptions>({
  name: "video",
  group: "block",
  atom: true,
  draggable: true,
  selectable: true,

  addOptions: () => ({}),

  addAttributes: () => ({
    id: schemaOwnedAttribute,
    title: schemaOwnedAttribute,
    size: schemaOwnedAttribute,
    type: schemaOwnedAttribute,
    durationMs: schemaOwnedAttribute,
    aspectRatio: schemaOwnedAttribute,
  }),

  parseHTML: () => [
    {
      tag: 'div[data-type="video"]',
      getAttrs: (element) =>
        Option.getOrElse(
          Schema.decodeUnknownOption(VideoHtmlAttrsSchema)({
            id: element.getAttribute("data-id"),
            title: element.getAttribute("data-title"),
            size: element.getAttribute("data-size"),
            type: element.getAttribute("data-mime-type"),
            durationMs: element.getAttribute("data-duration-ms"),
            aspectRatio: element.getAttribute("data-aspect-ratio"),
          }),
          () => false as const,
        ),
    },
  ],

  renderHTML: ({ node }) => [
    "div",
    {
      "data-type": "video",
      "data-id": node.attrs.id,
      "data-title": node.attrs.title,
      "data-size": node.attrs.size,
      "data-mime-type": node.attrs.type,
      "data-duration-ms": node.attrs.durationMs,
      "data-aspect-ratio": node.attrs.aspectRatio,
    },
    decodedVideoText(node.attrs),
  ],

  renderText: ({ node }) => decodedVideoText(node.attrs),
  renderMarkdown: (node) => decodedVideoText(node.attrs),

  addCommands() {
    return {
      setVideo:
        (attrs) =>
        ({ commands }) =>
          commands.insertContent({ type: this.name, attrs }),
    };
  },
});
