import { Schema } from "effect";
import { ReintersectDocumentComponentError } from "#internal/componentErrors";
import { ReintersectDocumentErrorPathSchema } from "#internal/errorFields";

export { ReintersectDocumentComponentError } from "#internal/componentErrors";
export {
  errorFields,
  type ReintersectDocumentErrorPath,
  ReintersectDocumentErrorPathSchema,
} from "#internal/errorFields";

const receivedType = Schema.Literal(
  "array",
  "array-buffer",
  "bigint",
  "blob",
  "boolean",
  "function",
  "null",
  "number",
  "object",
  "promise",
  "string",
  "symbol",
  "uint8-array",
  "undefined",
);

const common = { message: Schema.String, path: ReintersectDocumentErrorPathSchema };
/** The rendered value was not a Reintersect `Document` element. */
export class ReintersectDocumentInvalidRootError extends Schema.TaggedError<ReintersectDocumentInvalidRootError>()(
  "ReintersectDocumentInvalidRootError",
  {
    ...common,
    reason: Schema.Literal("not-element", "not-document"),
    receivedType,
  },
) {}

/** The document contains no meaningful content. */
export class ReintersectDocumentEmptyError extends Schema.TaggedError<ReintersectDocumentEmptyError>()(
  "ReintersectDocumentEmptyError",
  common,
) {}

/** A child or intrinsic element is unsupported by the document authoring runtime. */
export class ReintersectDocumentInvalidElementError extends Schema.TaggedError<ReintersectDocumentInvalidElementError>()(
  "ReintersectDocumentInvalidElementError",
  {
    ...common,
    element: Schema.optional(Schema.String),
    reason: Schema.Literal("unsupported-child", "unsupported-element", "unsupported-intrinsic"),
    receivedType,
  },
) {}

/** An otherwise valid element appears in an invalid structural position. */
export class ReintersectDocumentInvalidStructureError extends Schema.TaggedError<ReintersectDocumentInvalidStructureError>()(
  "ReintersectDocumentInvalidStructureError",
  {
    ...common,
    child: Schema.optional(Schema.String),
    constraint: Schema.Literal(
      "blocks-only",
      "excluded-child",
      "incompatible-marks",
      "inline-only",
      "limit-exceeded",
      "list-item-leading-paragraph",
      "list-items-only",
      "no-children",
      "requires-child",
      "table-cells-only",
      "table-rows-only",
      "text-only",
    ),
    parent: Schema.String,
  },
) {}

/** An element contains missing, unknown, conflicting, or wrongly typed attributes. */
export class ReintersectDocumentInvalidAttributesError extends Schema.TaggedError<ReintersectDocumentInvalidAttributesError>()(
  "ReintersectDocumentInvalidAttributesError",
  {
    ...common,
    attribute: Schema.optional(Schema.String),
    element: Schema.String,
    reason: Schema.Literal(
      "blank",
      "conflicting",
      "invalid-format",
      "missing",
      "not-object",
      "out-of-range",
      "unknown",
      "wrong-type",
    ),
    receivedType,
  },
) {}

/** A code block uses a value outside {@link ReintersectCodeBlockLanguages}. */
export class ReintersectDocumentInvalidCodeBlockLanguageError extends Schema.TaggedError<ReintersectDocumentInvalidCodeBlockLanguageError>()(
  "ReintersectDocumentInvalidCodeBlockLanguageError",
  {
    ...common,
    language: Schema.optional(Schema.String),
    reason: Schema.Literal("unsupported-value", "wrong-type"),
  },
) {}

/** An emoji uses a value outside {@link ReintersectEmojiNames}. */
export class ReintersectDocumentInvalidEmojiNameError extends Schema.TaggedError<ReintersectDocumentInvalidEmojiNameError>()(
  "ReintersectDocumentInvalidEmojiNameError",
  {
    ...common,
    name: Schema.optional(Schema.String),
    reason: Schema.Literal("unsupported-value", "wrong-type"),
  },
) {}

/** A mention has an invalid type, identifier, slug, or reference combination. */
export class ReintersectDocumentInvalidMentionError extends Schema.TaggedError<ReintersectDocumentInvalidMentionError>()(
  "ReintersectDocumentInvalidMentionError",
  {
    ...common,
    id: Schema.optional(Schema.String),
    mentionType: Schema.optional(Schema.String),
    reason: Schema.Literal(
      "conflicting-reference",
      "invalid-id",
      "invalid-slug",
      "invalid-type",
      "missing-reference",
      "slug-not-allowed",
    ),
    slug: Schema.optional(Schema.String),
  },
) {}

/** A link destination uses an unsafe or unsupported URL form. */
export class ReintersectDocumentUnsafeLinkError extends Schema.TaggedError<ReintersectDocumentUnsafeLinkError>()(
  "ReintersectDocumentUnsafeLinkError",
  {
    ...common,
    href: Schema.String,
    reason: Schema.Literal(
      "backslash",
      "control-character",
      "protocol-relative",
      "unsupported-protocol",
    ),
  },
) {}

/** An image or file has an invalid source, identifier, filename, MIME type, or alternative text. */
export class ReintersectDocumentInvalidAssetError extends Schema.TaggedError<ReintersectDocumentInvalidAssetError>()(
  "ReintersectDocumentInvalidAssetError",
  {
    ...common,
    assetId: Schema.optional(Schema.String),
    element: Schema.Literal("file", "image"),
    mimeType: Schema.optional(Schema.String),
    name: Schema.optional(Schema.String),
    reason: Schema.Literal(
      "conflicting-branch",
      "conflicting-mime",
      "empty-source",
      "invalid-alt",
      "invalid-id",
      "invalid-mime",
      "invalid-name",
      "invalid-source",
    ),
  },
) {}

/** A numeric child is `NaN`, positive infinity, or negative infinity. */
export class ReintersectDocumentNonFiniteNumberError extends Schema.TaggedError<ReintersectDocumentNonFiniteNumberError>()(
  "ReintersectDocumentNonFiniteNumberError",
  common,
) {}

/** A recursive child array contains a cycle. */
export class ReintersectDocumentCyclicChildrenError extends Schema.TaggedError<ReintersectDocumentCyclicChildrenError>()(
  "ReintersectDocumentCyclicChildrenError",
  common,
) {}

/** Runtime schema and union of document root, child, and hierarchy failures. */
export const ReintersectDocumentStructureError = Schema.Union(
  ReintersectDocumentComponentError,
  ReintersectDocumentInvalidRootError,
  ReintersectDocumentEmptyError,
  ReintersectDocumentInvalidElementError,
  ReintersectDocumentInvalidStructureError,
  ReintersectDocumentNonFiniteNumberError,
  ReintersectDocumentCyclicChildrenError,
);
export type ReintersectDocumentStructureError = Schema.Schema.Type<
  typeof ReintersectDocumentStructureError
>;

/** Runtime schema and union of semantic attribute failures. */
export const ReintersectDocumentAttributeError = Schema.Union(
  ReintersectDocumentInvalidAttributesError,
  ReintersectDocumentInvalidCodeBlockLanguageError,
  ReintersectDocumentInvalidEmojiNameError,
  ReintersectDocumentInvalidMentionError,
  ReintersectDocumentUnsafeLinkError,
);
export type ReintersectDocumentAttributeError = Schema.Schema.Type<
  typeof ReintersectDocumentAttributeError
>;

/** Runtime schema and union of image and file failures. */
export const ReintersectDocumentAssetError = ReintersectDocumentInvalidAssetError;
export type ReintersectDocumentAssetError = Schema.Schema.Type<
  typeof ReintersectDocumentAssetError
>;

/** Runtime schema and complete error union produced while rendering Reintersect JSX. */
export const ReintersectDocumentRenderError = Schema.Union(
  ReintersectDocumentStructureError,
  ReintersectDocumentAttributeError,
  ReintersectDocumentAssetError,
);
export type ReintersectDocumentRenderError = Schema.Schema.Type<
  typeof ReintersectDocumentRenderError
>;
