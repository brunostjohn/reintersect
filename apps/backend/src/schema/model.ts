import { Schema } from "effect";

export const ToolMetaSchema = Schema.Struct({
  slug: Schema.String,
  toolName: Schema.String,
  toolkitSlug: Schema.String,
  name: Schema.String,
});
export type ToolMeta = Schema.Schema.Type<typeof ToolMetaSchema>;
