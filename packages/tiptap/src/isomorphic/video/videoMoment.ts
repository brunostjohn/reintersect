import type { VideoMomentOptions } from "./types.ts";
import { createInlineMarkdownSpec } from "@tiptap/core";
import { Option, Schema } from "effect";
import { inlineAtomBackspace } from "#lib/inlineAtom.ts";
import { createNodeBase } from "#lib/node.ts";
import { VideoMomentAttrsSchema, videoMomentText } from "./attrs.ts";

const VideoMomentStringAttrsSchema = Schema.Struct({
  ...VideoMomentAttrsSchema.fields,
  timeMs: Schema.compose(Schema.NumberFromString, VideoMomentAttrsSchema.fields.timeMs),
});

const decodeVideoMomentStringAttrs = Schema.decodeUnknownOption(VideoMomentStringAttrsSchema);

const SHORTCODE_ATTRIBUTE_PATTERN = /(\w+)=(?:"([^"]*)"|'([^']*)')/g;
const SHORTCODE_RESERVED_CHARACTER = /[%"'\]]/g;
const SHORTCODE_ESCAPE = /%(25|22|27|5D)/g;

const escapeShortcodeValue = (value: string) =>
  value.replace(
    SHORTCODE_RESERVED_CHARACTER,
    (character) => `%${character.charCodeAt(0).toString(16).toUpperCase()}`,
  );

const unescapeShortcodeValue = (value: string) =>
  value.replace(SHORTCODE_ESCAPE, (_, code: string) =>
    String.fromCharCode(Number.parseInt(code, 16)),
  );

const decodedVideoMomentText = (attrs: unknown) =>
  Option.match(Schema.decodeUnknownOption(VideoMomentAttrsSchema)(attrs), {
    onNone: () => "",
    onSome: videoMomentText,
  });

const schemaOwnedAttribute = { default: null, rendered: false, parseHTML: () => null };

export const VideoMoment = createNodeBase<VideoMomentOptions>({
  name: "videoMoment",
  group: "inline",
  inline: true,
  atom: true,
  selectable: true,

  addOptions: () => ({}),

  addAttributes: () => ({
    assetId: schemaOwnedAttribute,
    timeMs: schemaOwnedAttribute,
    label: schemaOwnedAttribute,
  }),

  parseHTML: () => [
    {
      tag: 'span[data-type="videoMoment"]',
      getAttrs: (element) =>
        Option.getOrElse(
          decodeVideoMomentStringAttrs({
            assetId: element.getAttribute("data-asset-id"),
            timeMs: element.getAttribute("data-time-ms"),
            label: element.getAttribute("data-label"),
          }),
          () => false as const,
        ),
    },
  ],

  renderHTML: ({ node }) => [
    "span",
    {
      "data-type": "videoMoment",
      "data-asset-id": node.attrs.assetId,
      "data-time-ms": node.attrs.timeMs,
      "data-label": node.attrs.label,
    },
    decodedVideoMomentText(node.attrs),
  ],

  renderText: ({ node }) => decodedVideoMomentText(node.attrs),

  addKeyboardShortcuts() {
    return { Backspace: inlineAtomBackspace(this.name) };
  },

  ...createInlineMarkdownSpec({
    nodeName: "videoMoment",
    name: "videoMoment",
    selfClosing: true,
    allowedAttributes: ["assetId", "timeMs", "label"],
    parseAttributes: (attrString: string) =>
      Option.getOrElse(
        decodeVideoMomentStringAttrs(
          Object.fromEntries(
            Array.from(
              attrString.matchAll(SHORTCODE_ATTRIBUTE_PATTERN),
              ([, key, doubleQuoted, singleQuoted]) => [
                key,
                unescapeShortcodeValue(doubleQuoted ?? singleQuoted ?? ""),
              ],
            ),
          ),
        ),
        () => ({}),
      ),
    serializeAttributes: (attrs: Record<string, unknown>) =>
      Object.entries(attrs)
        .filter(([, value]) => value !== undefined && value !== null)
        .map(([key, value]) => `${key}="${escapeShortcodeValue(String(value))}"`)
        .join(" "),
  }),
});
