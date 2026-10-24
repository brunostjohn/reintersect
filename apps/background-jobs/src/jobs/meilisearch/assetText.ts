import type { JSONContent } from "@tiptap/core";
import { getMatchingNodes } from "@reintersect/tiptap/isomorphic";
import { assetMarker } from "@reintersect/tiptap/server";
import { Array, HashMap, Option, pipe, Schema, String } from "effect";
import { withMessageAttachments } from "#ai/messageAttachments";

const OptionalText = Schema.optional(Schema.NullOr(Schema.String));

const OptionalNumber = Schema.optional(Schema.NullOr(Schema.Number));

const AssetKind = Schema.Literal("image", "file", "video");

const AssetNode = Schema.Struct({
  type: AssetKind,
  attrs: Schema.Struct({
    id: OptionalText,
    title: OptionalText,
    alt: OptionalText,
    type: OptionalText,
    size: OptionalNumber,
    durationMs: OptionalNumber,
  }),
});

interface AssetTextAttachment {
  readonly id: string;
  readonly fileName: string;
  readonly mimeType: string;
}

interface AssetTextOptions {
  readonly content: JSONContent;
  readonly attachments?: ReadonlyArray<AssetTextAttachment>;
}

export const assetText = ({ content, attachments = [] }: AssetTextOptions) => {
  const mimeTypes = HashMap.fromIterable(
    Array.map(attachments, ({ id, mimeType }) => [id, mimeType] as const),
  );

  return pipe(
    getMatchingNodes(withMessageAttachments({ content, attachments }), AssetKind.literals),
    Array.filterMap((node) => Schema.decodeUnknownOption(AssetNode)(node)),
    Array.map(({ type, attrs }) =>
      assetMarker({
        id: null,
        kind: type,
        title: attrs.title ?? attrs.alt,
        type:
          attrs.type ??
          Option.getOrNull(
            Option.flatMap(Option.fromNullable(attrs.id), (id) => HashMap.get(mimeTypes, id)),
          ),
        size: attrs.size,
        durationMs: attrs.durationMs,
      }),
    ),
    Array.join("\n"),
  );
};

export const assetTextField = (text: string) =>
  Option.match(Option.liftPredicate(text, String.isNonEmpty), {
    onNone: () => ({}),
    onSome: (value) => ({ assetText: value }),
  });
