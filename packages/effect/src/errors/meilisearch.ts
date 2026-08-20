import { Schema } from "effect";

export class MeilisearchGenericCause extends Schema.TaggedError<MeilisearchGenericCause>()(
  "MeilisearchGenericCause",
  {
    originalError: Schema.Option(Schema.Any),
    message: Schema.String,
  },
) {}

export class MeilisearchAddDocumentCause extends Schema.TaggedError<MeilisearchAddDocumentCause>()(
  "MeilisearchAddDocumentCause",
  {
    originalError: Schema.Option(Schema.Any),
    message: Schema.String,
  },
) {}

export class MeilisearchAddDocumentsCause extends Schema.TaggedError<MeilisearchAddDocumentsCause>()(
  "MeilisearchAddDocumentsCause",
  {
    originalError: Schema.Option(Schema.Any),
    message: Schema.String,
  },
) {}

export class MeilisearchDeleteDocumentCause extends Schema.TaggedError<MeilisearchDeleteDocumentCause>()(
  "MeilisearchDeleteDocumentCause",
  {
    originalError: Schema.Option(Schema.Any),
    message: Schema.String,
  },
) {}

export class MeilisearchListDocumentIdsCause extends Schema.TaggedError<MeilisearchListDocumentIdsCause>()(
  "MeilisearchListDocumentIdsCause",
  {
    originalError: Schema.Option(Schema.Any),
    message: Schema.String,
  },
) {}

export class MeilisearchSearchCause extends Schema.TaggedError<MeilisearchSearchCause>()(
  "MeilisearchSearchCause",
  {
    originalError: Schema.Option(Schema.Any),
    message: Schema.String,
  },
) {}

export class MeilisearchUpdateDocumentCause extends Schema.TaggedError<MeilisearchUpdateDocumentCause>()(
  "MeilisearchUpdateDocumentCause",
  {
    originalError: Schema.Option(Schema.Any),
    message: Schema.String,
  },
) {}

export class MeilisearchUpdateDocumentsCause extends Schema.TaggedError<MeilisearchUpdateDocumentsCause>()(
  "MeilisearchUpdateDocumentsCause",
  {
    originalError: Schema.Option(Schema.Any),
    message: Schema.String,
  },
) {}

export class MeilisearchGetKeysCause extends Schema.TaggedError<MeilisearchGetKeysCause>()(
  "MeilisearchGetKeysCause",
  {
    originalError: Schema.Option(Schema.Any),
    message: Schema.String,
  },
) {}

export class MeilisearchWaitForTaskCause extends Schema.TaggedError<MeilisearchWaitForTaskCause>()(
  "MeilisearchWaitForTaskCause",
  {
    errorCode: Schema.Option(Schema.String),
    originalError: Schema.Option(Schema.Any),
    message: Schema.String,
    taskStatus: Schema.Option(Schema.String),
    taskUid: Schema.Number,
  },
) {}

export type AnyMeilisearchCause =
  | MeilisearchAddDocumentCause
  | MeilisearchAddDocumentsCause
  | MeilisearchDeleteDocumentCause
  | MeilisearchListDocumentIdsCause
  | MeilisearchSearchCause
  | MeilisearchUpdateDocumentCause
  | MeilisearchUpdateDocumentsCause
  | MeilisearchGetKeysCause
  | MeilisearchWaitForTaskCause
  | MeilisearchGenericCause;
export const AnyMeilisearchCause = Schema.Union(
  MeilisearchAddDocumentCause,
  MeilisearchAddDocumentsCause,
  MeilisearchDeleteDocumentCause,
  MeilisearchListDocumentIdsCause,
  MeilisearchSearchCause,
  MeilisearchUpdateDocumentCause,
  MeilisearchUpdateDocumentsCause,
  MeilisearchGetKeysCause,
  MeilisearchWaitForTaskCause,
  MeilisearchGenericCause,
);

export class MeilisearchError extends Schema.TaggedError<MeilisearchError>()("MeilisearchError", {
  cause: AnyMeilisearchCause,
}) {}
