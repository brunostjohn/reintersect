import { Data, Schema } from "effect";

/** Schema for the property/index path attached to a document-rendering error. */
export const ReintersectDocumentErrorPathSchema = Schema.Data(
  Schema.Array(Schema.Union(Schema.String, Schema.JsonNumber)),
);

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
export class ReintersectDocumentInvalidRootError extends Schema.TaggedError<ReintersectDocumentInvalidRootError>(
  "ReintersectDocumentInvalidRootError",
)("ReintersectDocumentInvalidRootError", {
  ...common,
  reason: Schema.Literal("not-element", "not-document"),
  receivedType,
}) {}

/** The document contains no meaningful content. */
export class ReintersectDocumentEmptyError extends Schema.TaggedError<ReintersectDocumentEmptyError>(
  "ReintersectDocumentEmptyError",
)("ReintersectDocumentEmptyError", common) {}

/** A child or intrinsic element is unsupported by the document authoring runtime. */
export class ReintersectDocumentInvalidElementError extends Schema.TaggedError<ReintersectDocumentInvalidElementError>(
  "ReintersectDocumentInvalidElementError",
)("ReintersectDocumentInvalidElementError", {
  ...common,
  element: Schema.optional(Schema.String),
  reason: Schema.Literal("unsupported-child", "unsupported-element", "unsupported-intrinsic"),
  receivedType,
}) {}

/** An otherwise valid element appears in an invalid structural position. */
export class ReintersectDocumentInvalidStructureError extends Schema.TaggedError<ReintersectDocumentInvalidStructureError>(
  "ReintersectDocumentInvalidStructureError",
)("ReintersectDocumentInvalidStructureError", {
  ...common,
  child: Schema.optional(Schema.String),
  constraint: Schema.Literal(
    "blocks-only",
    "incompatible-marks",
    "inline-only",
    "list-item-leading-paragraph",
    "list-items-only",
    "no-children",
    "requires-child",
    "text-only",
  ),
  parent: Schema.String,
}) {}

/** An element contains missing, unknown, conflicting, or wrongly typed attributes. */
export class ReintersectDocumentInvalidAttributesError extends Schema.TaggedError<ReintersectDocumentInvalidAttributesError>(
  "ReintersectDocumentInvalidAttributesError",
)("ReintersectDocumentInvalidAttributesError", {
  ...common,
  attribute: Schema.optional(Schema.String),
  element: Schema.String,
  reason: Schema.Literal(
    "blank",
    "conflicting",
    "missing",
    "not-object",
    "out-of-range",
    "unknown",
    "wrong-type",
  ),
  receivedType,
}) {}

/** A code block uses a value outside {@link ReintersectCodeBlockLanguages}. */
export class ReintersectDocumentInvalidCodeBlockLanguageError extends Schema.TaggedError<ReintersectDocumentInvalidCodeBlockLanguageError>(
  "ReintersectDocumentInvalidCodeBlockLanguageError",
)("ReintersectDocumentInvalidCodeBlockLanguageError", {
  ...common,
  language: Schema.optional(Schema.String),
  reason: Schema.Literal("unsupported-value", "wrong-type"),
}) {}

/** An emoji uses a value outside {@link ReintersectEmojiNames}. */
export class ReintersectDocumentInvalidEmojiNameError extends Schema.TaggedError<ReintersectDocumentInvalidEmojiNameError>(
  "ReintersectDocumentInvalidEmojiNameError",
)("ReintersectDocumentInvalidEmojiNameError", {
  ...common,
  name: Schema.optional(Schema.String),
  reason: Schema.Literal("unsupported-value", "wrong-type"),
}) {}

/** A mention has an invalid type, identifier, slug, or reference combination. */
export class ReintersectDocumentInvalidMentionError extends Schema.TaggedError<ReintersectDocumentInvalidMentionError>(
  "ReintersectDocumentInvalidMentionError",
)("ReintersectDocumentInvalidMentionError", {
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
}) {}

/** A link destination uses an unsafe or unsupported URL form. */
export class ReintersectDocumentUnsafeLinkError extends Schema.TaggedError<ReintersectDocumentUnsafeLinkError>(
  "ReintersectDocumentUnsafeLinkError",
)("ReintersectDocumentUnsafeLinkError", {
  ...common,
  href: Schema.String,
  reason: Schema.Literal(
    "backslash",
    "control-character",
    "protocol-relative",
    "unsupported-protocol",
  ),
}) {}

/** An image or file has an invalid source, identifier, filename, MIME type, or alternative text. */
export class ReintersectDocumentInvalidAssetError extends Schema.TaggedError<ReintersectDocumentInvalidAssetError>(
  "ReintersectDocumentInvalidAssetError",
)("ReintersectDocumentInvalidAssetError", {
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
}) {}

/** A numeric child is `NaN`, positive infinity, or negative infinity. */
export class ReintersectDocumentNonFiniteNumberError extends Schema.TaggedError<ReintersectDocumentNonFiniteNumberError>(
  "ReintersectDocumentNonFiniteNumberError",
)("ReintersectDocumentNonFiniteNumberError", common) {}

/** A recursive child array contains a cycle. */
export class ReintersectDocumentCyclicChildrenError extends Schema.TaggedError<ReintersectDocumentCyclicChildrenError>(
  "ReintersectDocumentCyclicChildrenError",
)("ReintersectDocumentCyclicChildrenError", common) {}

/** Runtime schema and union of document root, child, and hierarchy failures. */
export const ReintersectDocumentStructureError = Schema.Union(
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

/** A precise location within an authored document. */
export type ReintersectDocumentErrorPath = Schema.Schema.Type<
  typeof ReintersectDocumentErrorPathSchema
>;

export const errorFields = (message: string, path: ReadonlyArray<string | number>) => ({
  message,
  path: Data.array(path),
});
