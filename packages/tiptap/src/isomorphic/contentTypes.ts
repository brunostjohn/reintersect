import { Schema } from "effect";

export const TiptapContentTypeSchema = Schema.Literal(
  "posts",
  "messages",
  "comments",
  "resolutionNote",
  "title",
  "decisions",
  "agentPrompt",
);

export type TiptapContentType = typeof TiptapContentTypeSchema.Type;
