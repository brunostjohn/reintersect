import type {
  GetConnectorToolSchemasOutput,
  SearchConnectorToolsOutput,
} from "@reintersect/database/agentTranscript";
import type { GetConnectorToolSchemasInput, SearchConnectorToolsInput } from "./toolsSchemas";
import type { ConnectedToolsTurn } from "./toolsTypes";
import { getConnectorToolSchemas, searchConnectorTools } from "@reintersect/effect/services";
import { tool } from "ai";
import { Array, Effect, Record, Runtime, Struct } from "effect";
import { schemasInputSchema, searchInputSchema } from "./toolsSchemas";

export type ConnectedToolSearchServices = Effect.Effect.Context<
  ReturnType<typeof searchConnectorTools>
>;

const unavailableSearchOutput = (message: string) => ({
  successful: false as const,
  error: message,
  data: { results: [], tool_schemas: {}, toolkit_connection_statuses: [], connect_suggestions: [] },
});

const unavailableSchemasOutput = (message: string): GetConnectorToolSchemasOutput => ({
  successful: false,
  error: message,
  data: { tool_schemas: {}, not_found: [] },
});

const catalogActor = ({
  actor,
  personalConnections,
  personalAllowlist,
  readOnly,
  mcpConnectors,
}: ConnectedToolsTurn) => ({
  memberId: actor.memberId,
  orgId: actor.orgId,
  personalConnections,
  personalAllowlist,
  readOnly,
  mcpConnectors,
});

const spanAttributes = (turn: ConnectedToolsTurn) => ({
  "connected_tools.agent_kind": turn.agentKind,
  "connected_tools.mode": turn.mode,
});

const rankedSlugs = ({ data }: SearchConnectorToolsOutput) =>
  Array.flatMap(data.results, ({ index, primary_tool_slugs, related_tool_slugs }) => [
    ...Array.map(primary_tool_slugs, (slug, rank) => `${index}:primary:${rank + 1}:${slug}`),
    ...Array.map(related_tool_slugs, (slug, rank) => `${index}:related:${rank + 1}:${slug}`),
  ]);

const searchTools = (turn: ConnectedToolsTurn, input: SearchConnectorToolsInput) =>
  searchConnectorTools({
    actor: catalogActor(turn),
    mode: turn.mode,
    queries: Array.map(input.queries, Struct.pick("use_case", "known_fields")),
    toolkits: input.toolkits ?? [],
  }).pipe(
    Effect.tap((output) =>
      Effect.annotateCurrentSpan({
        "connected_tools.returned": rankedSlugs(output),
        "connected_tools.connect_suggestions": Array.map(
          output.data.connect_suggestions,
          ({ toolkit }) => toolkit,
        ),
      }),
    ),
    Effect.catchTag("ConnectedToolCatalogUnavailableError", ({ dependency, message }) =>
      Effect.annotateCurrentSpan("connected_tools.unavailable", dependency).pipe(
        Effect.as(unavailableSearchOutput(message)),
      ),
    ),
    Effect.withSpan("ai.connectedTools.searchTool", {
      attributes: {
        ...spanAttributes(turn),
        "connected_tools.queries": Array.map(input.queries, ({ use_case }) => use_case),
        "connected_tools.toolkits": input.toolkits ?? [],
      },
    }),
  );

const toolSchemas = (turn: ConnectedToolsTurn, input: GetConnectorToolSchemasInput) =>
  getConnectorToolSchemas({ actor: catalogActor(turn), slugs: input.tool_slugs }).pipe(
    Effect.tap(({ data }) =>
      Effect.annotateCurrentSpan({
        "connected_tools.returned": Record.keys(data.tool_schemas),
        "connected_tools.not_found": Array.map(data.not_found, ({ tool_slug }) => tool_slug),
      }),
    ),
    Effect.catchTag("ConnectedToolCatalogUnavailableError", ({ dependency, message }) =>
      Effect.annotateCurrentSpan("connected_tools.unavailable", dependency).pipe(
        Effect.as(unavailableSchemasOutput(message)),
      ),
    ),
    Effect.withSpan("ai.connectedTools.schemasTool", {
      attributes: { ...spanAttributes(turn), "connected_tools.requested": input.tool_slugs },
    }),
  );

export interface ConnectedToolLookupOptions {
  readonly turn: ConnectedToolsTurn;
  readonly runtime: Runtime.Runtime<ConnectedToolSearchServices>;
  readonly description: string;
}

export const searchConnectorToolsTool = ({
  turn,
  runtime,
  description,
}: ConnectedToolLookupOptions) =>
  tool({
    description,
    inputSchema: searchInputSchema,
    execute: (input, { abortSignal }) =>
      Runtime.runPromise(runtime, searchTools(turn, input), { signal: abortSignal }),
  });

export const getConnectorToolSchemasTool = ({
  turn,
  runtime,
  description,
}: ConnectedToolLookupOptions) =>
  tool({
    description,
    inputSchema: schemasInputSchema,
    execute: (input, { abortSignal }) =>
      Runtime.runPromise(runtime, toolSchemas(turn, input), { signal: abortSignal }),
  });
