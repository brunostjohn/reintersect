import type { ToolSearchTarget } from "./types";
import {
  ConnectorSearchResult,
  ConnectorToolkitStatus,
  ConnectSuggestion,
} from "@reintersect/database/agentTranscript";
import { Array, Option, pipe, Schema } from "effect";

const SearchOutput = Schema.Struct({
  data: Schema.Struct({
    results: Schema.optional(Schema.Array(Schema.Unknown)),
    toolkit_connection_statuses: Schema.optional(Schema.Array(Schema.Unknown)),
    connect_suggestions: Schema.Array(Schema.Unknown),
  }),
});

const SearchResult = ConnectorSearchResult.pipe(Schema.pick("index", "use_case", "toolkits"));

const Suggestion = ConnectSuggestion.pipe(Schema.pick("toolkit", "source", "name"));

const ConnectionStatus = ConnectorToolkitStatus.pipe(
  Schema.pick("toolkit", "source", "healthy", "auth_type"),
);

export const toolSearchViewOf = (output: unknown) =>
  Option.map(Schema.decodeUnknownOption(SearchOutput)(output), ({ data }) => ({
    queries: Array.filterMap(data.results ?? [], (result) =>
      Option.map(
        Schema.decodeUnknownOption(SearchResult)(result),
        ({ index, use_case, toolkits }) => ({
          index,
          useCase: use_case,
          toolkits: Array.dedupe(toolkits),
        }),
      ),
    ),
    targets: [
      ...Array.filterMap(data.connect_suggestions, (suggestion) =>
        Option.map(
          Schema.decodeUnknownOption(Suggestion)(suggestion),
          ({ toolkit, source, name }): ToolSearchTarget => ({
            kind: "suggestion",
            toolkit,
            source,
            name,
            authType: undefined,
          }),
        ),
      ),
      ...Array.filterMap(data.toolkit_connection_statuses ?? [], (status) =>
        pipe(
          Schema.decodeUnknownOption(ConnectionStatus)(status),
          Option.filter(({ healthy }) => !healthy),
          Option.map(
            ({ toolkit, source, auth_type }): ToolSearchTarget => ({
              kind: "unhealthy",
              toolkit,
              source,
              name: undefined,
              authType: auth_type,
            }),
          ),
        ),
      ),
    ],
  }));
