import type { ConnectorToolSource } from "@reintersect/database/agentTranscript";
import type { IntegrationInstalledConnector } from "$lib/components/editor/adapters/types";
import type { ToolkitTarget, ToolSearchView } from "./types";
import {
  ConnectorSearchResult,
  ConnectorToolkitStatus,
  ConnectSuggestion,
} from "@reintersect/database/agentTranscript";
import { Array, Option, pipe, Schema } from "effect";

interface ToolkitTargetsOptions {
  readonly view: ToolSearchView;
  readonly connectors: ReadonlyArray<IntegrationInstalledConnector>;
  readonly toolkitName: (toolkit: string) => string;
}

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
  Option.map(
    Schema.decodeUnknownOption(SearchOutput)(output),
    ({ data }): ToolSearchView => ({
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
      suggestions: Array.filterMap(data.connect_suggestions, (suggestion) =>
        Schema.decodeUnknownOption(Suggestion)(suggestion),
      ),
      unhealthy: Array.filterMap(data.toolkit_connection_statuses ?? [], (status) =>
        pipe(
          Schema.decodeUnknownOption(ConnectionStatus)(status),
          Option.filter(({ healthy }) => !healthy),
          Option.map(({ toolkit, source, auth_type }) => ({
            toolkit,
            source,
            authType: auth_type,
          })),
        ),
      ),
    }),
  );

export const toolkitConnectorOf = (
  toolkit: string,
  connectors: ReadonlyArray<IntegrationInstalledConnector>,
) => Option.getOrUndefined(Array.findFirst(connectors, ({ slug }) => slug === toolkit));

interface TargetConnectorOptions {
  readonly toolkit: string;
  readonly source: ConnectorToolSource;
  readonly connectors: ReadonlyArray<IntegrationInstalledConnector>;
}

const targetConnectorOf = ({ toolkit, source, connectors }: TargetConnectorOptions) => {
  const connector = source === "mcp" ? toolkitConnectorOf(toolkit, connectors) : undefined;

  return Option.liftPredicate(connector, () => source === "composio" || connector !== undefined);
};

export const toolkitTargetsOf = ({ view, connectors, toolkitName }: ToolkitTargetsOptions) => [
  ...Array.filterMap(view.suggestions, ({ toolkit, source, name }) =>
    Option.map(
      targetConnectorOf({ toolkit, source, connectors }),
      (connector): ToolkitTarget => ({
        kind: "suggestion",
        toolkit,
        name,
        authType: undefined,
        connector,
      }),
    ),
  ),
  ...Array.filterMap(view.unhealthy, ({ toolkit, source, authType }) =>
    Option.map(
      targetConnectorOf({ toolkit, source, connectors }),
      (connector): ToolkitTarget => ({
        kind: "unhealthy",
        toolkit,
        name: connector?.name ?? toolkitName(toolkit),
        authType,
        connector,
      }),
    ),
  ),
];
