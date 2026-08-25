import { Schema } from "effect";

export const ToolkitAuthTypeSchema = Schema.Literal("user", "workspace", "both");
export type ToolkitAuthType = Schema.Schema.Type<typeof ToolkitAuthTypeSchema>;

export const MultiExecuteAuthSchema = Schema.Literal("user", "workspace");
export type MultiExecuteAuth = Schema.Schema.Type<typeof MultiExecuteAuthSchema>;

const MultiExecuteItemSchema = Schema.Struct(
  {
    tool_slug: Schema.optional(Schema.String),
    auth: Schema.optional(Schema.Unknown),
  },
  { key: Schema.String, value: Schema.Unknown },
);
export type MultiExecuteItem = Schema.Schema.Type<typeof MultiExecuteItemSchema>;

export const MultiExecuteParamsSchema = Schema.Struct(
  { tools: Schema.Array(MultiExecuteItemSchema) },
  { key: Schema.String, value: Schema.Unknown },
);

export const SearchStatusEntrySchema = Schema.Struct(
  {
    toolkit: Schema.String,
    has_active_connection: Schema.optional(Schema.Boolean),
    status_message: Schema.optional(Schema.String),
  },
  { key: Schema.String, value: Schema.Unknown },
);
export type SearchStatusEntry = Schema.Schema.Type<typeof SearchStatusEntrySchema>;

export const SearchResultSchema = Schema.Struct(
  {
    data: Schema.Struct(
      { toolkit_connection_statuses: Schema.Array(Schema.Unknown) },
      { key: Schema.String, value: Schema.Unknown },
    ),
  },
  { key: Schema.String, value: Schema.Unknown },
);
