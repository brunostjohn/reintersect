import { Schema } from "effect";

const JsonSchemaObject = Schema.Record({ key: Schema.String, value: Schema.Unknown });

const ConnectedToolSource = Schema.Literal("composio", "mcp");

const ToolkitAuthType = Schema.Literal("user", "workspace", "both");

export const ConnectorSearchResult = Schema.Struct({
  index: Schema.Number,
  use_case: Schema.String,
  primary_tool_slugs: Schema.Array(Schema.String),
  related_tool_slugs: Schema.Array(Schema.String),
  toolkits: Schema.Array(Schema.String),
});

export type ConnectorSearchResult = typeof ConnectorSearchResult.Type;

export const ConnectorToolSchemaEntry = Schema.Struct({
  tool_slug: Schema.String,
  toolkit: Schema.String,
  source: ConnectedToolSource,
  description: Schema.String,
  input_schema: Schema.optional(JsonSchemaObject),
});

export type ConnectorToolSchemaEntry = typeof ConnectorToolSchemaEntry.Type;

export const ConnectorToolkitStatus = Schema.Struct({
  toolkit: Schema.String,
  source: ConnectedToolSource,
  has_active_connection: Schema.Boolean,
  auth_type: Schema.optional(ToolkitAuthType),
  healthy: Schema.Boolean,
  status_message: Schema.String,
});

export type ConnectorToolkitStatus = typeof ConnectorToolkitStatus.Type;

export const ConnectSuggestion = Schema.Struct({
  toolkit: Schema.String,
  source: ConnectedToolSource,
  name: Schema.String,
  reason: Schema.String,
});

export type ConnectSuggestion = typeof ConnectSuggestion.Type;

export const SearchConnectorToolsOutput = Schema.Struct({
  successful: Schema.Literal(true),
  error: Schema.Null,
  data: Schema.Struct({
    results: Schema.Array(ConnectorSearchResult),
    tool_schemas: Schema.Record({ key: Schema.String, value: ConnectorToolSchemaEntry }),
    toolkit_connection_statuses: Schema.Array(ConnectorToolkitStatus),
    connect_suggestions: Schema.Array(ConnectSuggestion),
  }),
});

export type SearchConnectorToolsOutput = typeof SearchConnectorToolsOutput.Type;

const emptyList = () => [];

const StoredSearchResult = Schema.Struct({
  index: Schema.optional(Schema.Number),
  use_case: Schema.optionalWith(Schema.String, { default: () => "" }),
  primary_tool_slugs: Schema.optionalWith(Schema.Array(Schema.String), { default: emptyList }),
  related_tool_slugs: Schema.optionalWith(Schema.Array(Schema.String), { default: emptyList }),
  toolkits: Schema.optionalWith(Schema.Array(Schema.String), { default: emptyList }),
});

const StoredToolSchemaEntry = Schema.Struct({
  tool_slug: Schema.optional(Schema.String),
  toolkit: Schema.optional(Schema.String),
  source: Schema.optionalWith(ConnectedToolSource, { default: () => "composio" as const }),
  description: Schema.optional(Schema.NullOr(Schema.String)),
  input_schema: Schema.optional(Schema.NullOr(JsonSchemaObject)),
});

const StoredToolkitStatus = Schema.Struct({
  toolkit: Schema.String,
  source: Schema.optionalWith(ConnectedToolSource, { default: () => "composio" as const }),
  has_active_connection: Schema.optionalWith(Schema.Boolean, { default: () => false }),
  auth_type: Schema.optional(Schema.String),
  healthy: Schema.optionalWith(Schema.Boolean, { default: () => true }),
  status_message: Schema.optionalWith(Schema.String, { default: () => "" }),
});

const StoredConnectSuggestion = Schema.Struct({
  toolkit: Schema.String,
  source: Schema.optionalWith(ConnectedToolSource, { default: () => "composio" as const }),
  name: Schema.String,
  reason: Schema.optionalWith(Schema.String, { default: () => "" }),
});

export const StoredSearchConnectorToolsOutput = Schema.Struct({
  successful: Schema.Boolean,
  error: Schema.optional(Schema.NullOr(Schema.String)),
  data: Schema.Struct({
    results: Schema.optionalWith(Schema.Array(StoredSearchResult), { default: emptyList }),
    tool_schemas: Schema.optionalWith(
      Schema.Record({ key: Schema.String, value: StoredToolSchemaEntry }),
      { default: () => ({}) },
    ),
    toolkit_connection_statuses: Schema.optionalWith(Schema.Array(StoredToolkitStatus), {
      default: emptyList,
    }),
    connect_suggestions: Schema.optionalWith(Schema.Array(StoredConnectSuggestion), {
      default: emptyList,
    }),
  }),
});

export type StoredSearchConnectorToolsOutput = typeof StoredSearchConnectorToolsOutput.Type;

export const ConnectorToolSchemaDetail = Schema.Struct({
  tool_slug: Schema.String,
  toolkit: Schema.String,
  source: ConnectedToolSource,
  description: Schema.String,
  input_schema: JsonSchemaObject,
});

export type ConnectorToolSchemaDetail = typeof ConnectorToolSchemaDetail.Type;

export const ConnectorToolNotFound = Schema.Struct({
  tool_slug: Schema.String,
  did_you_mean: Schema.Array(Schema.String),
});

export type ConnectorToolNotFound = typeof ConnectorToolNotFound.Type;

export const GetConnectorToolSchemasOutput = Schema.Struct({
  successful: Schema.Boolean,
  error: Schema.NullOr(Schema.String),
  data: Schema.Struct({
    tool_schemas: Schema.Record({ key: Schema.String, value: ConnectorToolSchemaDetail }),
    not_found: Schema.Array(ConnectorToolNotFound),
  }),
});

export type GetConnectorToolSchemasOutput = typeof GetConnectorToolSchemasOutput.Type;
