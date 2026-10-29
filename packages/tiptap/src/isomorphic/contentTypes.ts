import { Schema } from "effect";

export const TiptapContentTypeSchema = Schema.Literal(
  "posts",
  "messages",
  "comments",
  "resolutionNote",
  "title",
  "decisions",
  "agentPrompt",
  "story",
);

export type TiptapContentType = typeof TiptapContentTypeSchema.Type;
