import { Schema } from "effect";
import { OptionalText, PreviewText, slimPayload } from "#agentTranscript/previewFields";

const PreviewSource = Schema.optional(Schema.Literal("composio", "mcp"));

const SearchToolsInput = Schema.Struct({
  queries: Schema.optional(Schema.Array(Schema.Struct({ use_case: OptionalText }))),
});

export const SearchConnectorToolsPreview = Schema.Struct({
  data: Schema.Struct({
    results: Schema.Array(
      Schema.Struct({
        index: Schema.optional(Schema.Number),
        use_case: OptionalText,
        toolkits: Schema.optional(Schema.Array(PreviewText)),
      }),
    ),
    connect_suggestions: Schema.Array(
      Schema.Struct({ toolkit: PreviewText, name: PreviewText, source: PreviewSource }),
    ),
    toolkit_connection_statuses: Schema.optional(
      Schema.Array(
        Schema.Struct({
          toolkit: PreviewText,
          source: PreviewSource,
          healthy: Schema.optional(Schema.Boolean),
          auth_type: Schema.optional(Schema.Literal("user", "workspace", "both")),
        }),
      ),
    ),
  }),
});

export type SearchConnectorToolsPreview = typeof SearchConnectorToolsPreview.Type;

export const searchToolsPayload = slimPayload(
  Schema.decodeUnknownOption(SearchToolsInput),
  Schema.decodeUnknownOption(SearchConnectorToolsPreview),
);
