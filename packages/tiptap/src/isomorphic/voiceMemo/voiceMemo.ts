import type { VoiceMemoOptions } from "./types.ts";
import { Option, Schema } from "effect";
import { createNodeBase } from "#lib/node.ts";
import {
  VOICE_MEMO,
  VoiceMemoAttrsSchema,
  voiceMemoAttrsOption,
  voiceMemoHtmlAttributes,
  voiceMemoText,
} from "./attrs.ts";

const VoiceMemoHtmlAttrsSchema = Schema.Struct({
  ...VoiceMemoAttrsSchema.fields,
  durationMs: Schema.compose(Schema.NumberFromString, VoiceMemoAttrsSchema.fields.durationMs),
  peaks: Schema.parseJson(VoiceMemoAttrsSchema.fields.peaks),
  size: Schema.compose(Schema.NumberFromString, VoiceMemoAttrsSchema.fields.size),
});

const decodedVoiceMemoText = (attrs: unknown) =>
  Option.match(voiceMemoAttrsOption(attrs), { onNone: () => "", onSome: voiceMemoText });

const schemaOwnedAttribute = { default: null, rendered: false, parseHTML: () => null };

export const VoiceMemo = createNodeBase<VoiceMemoOptions>({
  name: VOICE_MEMO,
  group: "block",
  atom: true,
  selectable: true,

  addOptions: () => ({}),

  addAttributes: () => ({
    id: schemaOwnedAttribute,
    durationMs: schemaOwnedAttribute,
    peaks: schemaOwnedAttribute,
    mimeType: schemaOwnedAttribute,
    size: schemaOwnedAttribute,
  }),

  parseHTML: () => [
    {
      tag: `div[data-type="${VOICE_MEMO}"]`,
      getAttrs: (element) =>
        Option.getOrElse(
          Schema.decodeUnknownOption(VoiceMemoHtmlAttrsSchema)({
            id: element.getAttribute("data-id"),
            durationMs: element.getAttribute("data-duration-ms"),
            peaks: element.getAttribute("data-peaks"),
            mimeType: element.getAttribute("data-mime-type"),
            size: element.getAttribute("data-size"),
          }),
          () => false as const,
        ),
    },
  ],

  renderHTML: ({ node }) => [
    "div",
    voiceMemoHtmlAttributes(node.attrs),
    decodedVoiceMemoText(node.attrs),
  ],

  renderText: ({ node }) => decodedVoiceMemoText(node.attrs),
  renderMarkdown: (node) => decodedVoiceMemoText(node.attrs),
});
