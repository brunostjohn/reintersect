import type { JSONContent } from "@tiptap/core";
import { getMatchingNodes } from "@reintersect/tiptap/isomorphic/contentHelpers";
import { Array, pipe, Schema } from "effect";

const AttachmentKind = Schema.Literal("image", "file", "video", "voiceMemo");

const AttachmentNode = Schema.Struct({
  type: AttachmentKind,
  attrs: Schema.Struct({ id: Schema.NonEmptyTrimmedString }),
});

const decodeAttachmentNode = Schema.decodeUnknownOption(AttachmentNode);

export const attachmentRefs = (content: JSONContent) =>
  pipe(
    getMatchingNodes(content, AttachmentKind.literals),
    Array.filterMap((node) => decodeAttachmentNode(node)),
    Array.map((node) => ({ id: node.attrs.id, kind: node.type })),
    Array.dedupeWith((left, right) => left.id === right.id),
  );
