import type { ReintersectTypedDocumentNode } from "./types";
import { Array, pipe, Schema } from "effect";
import {
  CodeBlockAttrsSchema,
  CustomEmojiAttrsSchema,
  EmojiAttrsSchema,
  FileAttrsSchema,
  HeadingAttrsSchema,
  ImageAttrsSchema,
  MentionAttrsSchema,
  OrderedListAttrsSchema,
  ReferenceAttrsSchema,
  TableCellAttrsSchema,
  VideoAttrsSchema,
  VideoMomentAttrsSchema,
} from "./attrs";
import { ReintersectDocumentMarkSchema, UnknownAttrsSchema } from "./marks";
import { ReintersectQuoteAttrsSchema } from "./quote";

/** Node types that never carry attributes. */
export const REINTERSECT_PLAIN_DOCUMENT_NODE_TYPES = [
  "blockquote",
  "bulletList",
  "doc",
  "hardBreak",
  "horizontalRule",
  "listItem",
  "paragraph",
  "table",
  "tableRow",
  "text",
] as const;

const KNOWN_NODE_TYPES: ReadonlyArray<string> = [
  ...REINTERSECT_PLAIN_DOCUMENT_NODE_TYPES,
  "codeBlock",
  "customEmoji",
  "emoji",
  "externalReference",
  "file",
  "heading",
  "image",
  "mention",
  "orderedList",
  "quote",
  "referenceBlock",
  "tableCell",
  "tableHeader",
  "video",
  "videoMoment",
];

const childFields = {
  content: Schema.optional(
    Schema.Array(
      Schema.suspend(
        (): Schema.Schema<ReintersectTypedDocumentNode> => ReintersectDocumentNodeSchema,
      ),
    ),
  ),
  marks: Schema.optional(Schema.Array(ReintersectDocumentMarkSchema)),
  text: Schema.optional(Schema.String),
};

const attributedNode = <
  Type extends Schema.Schema.AnyNoContext,
  Attrs extends Schema.Schema.AnyNoContext,
>(
  type: Type,
  attrs: Attrs,
) => Schema.Struct({ attrs, type, ...childFields });

/**
 * Every node of a stored Reintersect document, with typed attributes for known nodes.
 *
 * @remarks Node types added later decode through an open fallback that keeps their attributes
 * untyped. A known node type with malformed attributes fails instead of falling back.
 */
export const ReintersectDocumentNodeSchema: Schema.Schema<ReintersectTypedDocumentNode> =
  Schema.Union(
    Schema.Struct({
      type: Schema.Literal(...REINTERSECT_PLAIN_DOCUMENT_NODE_TYPES),
      ...childFields,
    }),
    attributedNode(Schema.Literal("codeBlock"), CodeBlockAttrsSchema),
    attributedNode(Schema.Literal("customEmoji"), CustomEmojiAttrsSchema),
    attributedNode(Schema.Literal("emoji"), EmojiAttrsSchema),
    attributedNode(Schema.Literal("externalReference", "referenceBlock"), ReferenceAttrsSchema),
    attributedNode(Schema.Literal("file"), FileAttrsSchema),
    attributedNode(Schema.Literal("heading"), HeadingAttrsSchema),
    attributedNode(Schema.Literal("image"), ImageAttrsSchema),
    attributedNode(Schema.Literal("mention"), MentionAttrsSchema),
    attributedNode(Schema.Literal("orderedList"), OrderedListAttrsSchema),
    attributedNode(Schema.Literal("quote"), ReintersectQuoteAttrsSchema),
    attributedNode(Schema.Literal("tableCell", "tableHeader"), TableCellAttrsSchema),
    attributedNode(Schema.Literal("video"), VideoAttrsSchema),
    attributedNode(Schema.Literal("videoMoment"), VideoMomentAttrsSchema),
    Schema.Struct({
      attrs: Schema.optional(UnknownAttrsSchema),
      type: Schema.String.pipe(
        Schema.filter((type) => !pipe(KNOWN_NODE_TYPES, Array.contains(type)), {
          message: () => "Known nodes must match their own shape",
        }),
      ),
      ...childFields,
    }),
  );
