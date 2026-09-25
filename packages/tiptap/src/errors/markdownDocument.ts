import { Schema } from "effect";

export class MarkdownDocumentError extends Schema.TaggedError<MarkdownDocumentError>()(
  "MarkdownDocumentError",
  {
    reason: Schema.Literal("empty", "invalid-document", "too-complex", "too-long"),
  },
) {}
