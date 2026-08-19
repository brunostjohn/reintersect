import { Schema } from "effect";

export const TiptapContentTypeSchema = Schema.Literal(
  "posts",
  "messages",
  "comments",
  "title",
  "decisions",
);

export type TiptapContentType = typeof TiptapContentTypeSchema.Type;
