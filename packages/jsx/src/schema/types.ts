import type {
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
import type { ReintersectDocumentMarkSchema } from "./marks";
import type { REINTERSECT_PLAIN_DOCUMENT_NODE_TYPES } from "./nodes";
import type { ReintersectQuoteAttrsSchema } from "./quote";

/** A stored text mark. */
export type ReintersectTypedDocumentMark = typeof ReintersectDocumentMarkSchema.Type;

/** Node types that never carry attributes. */
export type ReintersectPlainDocumentNodeType =
  (typeof REINTERSECT_PLAIN_DOCUMENT_NODE_TYPES)[number];

interface ReintersectDocumentNodeChildren {
  readonly content?: ReadonlyArray<ReintersectTypedDocumentNode>;
  readonly marks?: ReadonlyArray<ReintersectTypedDocumentMark>;
  readonly text?: string;
}

/** A known node without attributes, such as a paragraph or text node. */
export interface ReintersectPlainDocumentNode extends ReintersectDocumentNodeChildren {
  readonly type: ReintersectPlainDocumentNodeType;
}

/** A known node and its typed attributes. */
export interface ReintersectAttributedDocumentNode<Type extends string, Attrs>
  extends ReintersectDocumentNodeChildren {
  readonly attrs: Attrs;
  readonly type: Type;
}

/** A node type added after this schema version; read it without assuming its attributes. */
export interface ReintersectUnknownDocumentNode extends ReintersectDocumentNodeChildren {
  readonly attrs?: { readonly [key: string]: unknown };
  readonly type: string;
}

/** Any node of a stored Reintersect document. */
export type ReintersectTypedDocumentNode =
  | ReintersectPlainDocumentNode
  | ReintersectAttributedDocumentNode<"codeBlock", typeof CodeBlockAttrsSchema.Type>
  | ReintersectAttributedDocumentNode<"customEmoji", typeof CustomEmojiAttrsSchema.Type>
  | ReintersectAttributedDocumentNode<"emoji", typeof EmojiAttrsSchema.Type>
  | ReintersectAttributedDocumentNode<
      "externalReference" | "referenceBlock",
      typeof ReferenceAttrsSchema.Type
    >
  | ReintersectAttributedDocumentNode<"file", typeof FileAttrsSchema.Type>
  | ReintersectAttributedDocumentNode<"heading", typeof HeadingAttrsSchema.Type>
  | ReintersectAttributedDocumentNode<"image", typeof ImageAttrsSchema.Type>
  | ReintersectAttributedDocumentNode<"mention", typeof MentionAttrsSchema.Type>
  | ReintersectAttributedDocumentNode<"orderedList", typeof OrderedListAttrsSchema.Type>
  | ReintersectAttributedDocumentNode<"quote", typeof ReintersectQuoteAttrsSchema.Type>
  | ReintersectAttributedDocumentNode<"tableCell" | "tableHeader", typeof TableCellAttrsSchema.Type>
  | ReintersectAttributedDocumentNode<"video", typeof VideoAttrsSchema.Type>
  | ReintersectAttributedDocumentNode<"videoMoment", typeof VideoMomentAttrsSchema.Type>
  | ReintersectUnknownDocumentNode;
