import { Schema } from "effect";

export class MeilisearchGenericCause extends Schema.TaggedError<MeilisearchGenericCause>(
  "MeilisearchGenericCause",
)("MeilisearchGenericCause", {
  originalError: Schema.Option(Schema.Any),
  message: Schema.String,
}) {}

export class MeilisearchAddDocumentCause extends Schema.TaggedError<MeilisearchAddDocumentCause>(
  "MeilisearchAddDocumentCause",
)("MeilisearchAddDocumentCause", {
  originalError: Schema.Option(Schema.Any),
  message: Schema.String,
}) {}

export class MeilisearchAddDocumentsCause extends Schema.TaggedError<MeilisearchAddDocumentsCause>(
  "MeilisearchAddDocumentsCause",
)("MeilisearchAddDocumentsCause", {
  originalError: Schema.Option(Schema.Any),
  message: Schema.String,
}) {}

export class MeilisearchDeleteDocumentCause extends Schema.TaggedError<MeilisearchDeleteDocumentCause>(
  "MeilisearchDeleteDocumentCause",
)("MeilisearchDeleteDocumentCause", {
  originalError: Schema.Option(Schema.Any),
  message: Schema.String,
}) {}

export class MeilisearchUpdateDocumentCause extends Schema.TaggedError<MeilisearchUpdateDocumentCause>(
  "MeilisearchUpdateDocumentCause",
)("MeilisearchUpdateDocumentCause", {
  originalError: Schema.Option(Schema.Any),
  message: Schema.String,
}) {}

export class MeilisearchUpdateDocumentsCause extends Schema.TaggedError<MeilisearchUpdateDocumentsCause>(
  "MeilisearchUpdateDocumentsCause",
)("MeilisearchUpdateDocumentsCause", {
  originalError: Schema.Option(Schema.Any),
  message: Schema.String,
}) {}

export class MeilisearchGetKeysCause extends Schema.TaggedError<MeilisearchGetKeysCause>(
  "MeilisearchGetKeysCause",
)("MeilisearchGetKeysCause", {
  originalError: Schema.Option(Schema.Any),
  message: Schema.String,
}) {}

export type AnyMeilisearchCause =
  | MeilisearchAddDocumentCause
  | MeilisearchAddDocumentsCause
  | MeilisearchDeleteDocumentCause
  | MeilisearchUpdateDocumentCause
  | MeilisearchUpdateDocumentsCause
  | MeilisearchGetKeysCause
  | MeilisearchGenericCause;
export const AnyMeilisearchCause = Schema.Union(
  MeilisearchAddDocumentCause,
  MeilisearchAddDocumentsCause,
  MeilisearchDeleteDocumentCause,
  MeilisearchUpdateDocumentCause,
  MeilisearchUpdateDocumentsCause,
  MeilisearchGetKeysCause,
  MeilisearchGenericCause,
);

export class MeilisearchError extends Schema.TaggedError<MeilisearchError>("MeilisearchError")(
  "MeilisearchError",
  {
    cause: AnyMeilisearchCause,
  },
) {}
