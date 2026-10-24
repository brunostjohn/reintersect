import type { RecordedConnectionItem } from "#evals/circleAgent/observationTypes";
import type { SimulatedResult, SimulatorState } from "#evals/circleAgent/simulatorState";
import type { CircleAgentEvalConnectionTool, CircleAgentEvalInput } from "#evals/circleAgent/types";
import {
  DEFAULT_SEARCH_TUNING,
  SEARCH_MAX_QUERIES,
  toolGoneMessage,
} from "@reintersect/effect/services";
import { Array, Effect, Either, Match, Option, pipe, Record, Ref, Schema } from "effect";
import { connectedToolDescriptions } from "#ai/connectedTools/toolsDescriptions";
import {
  ExecuteConnectorToolsInput,
  GetConnectorToolSchemasInput,
  SearchConnectorToolsInput,
} from "#ai/connectedTools/toolsSchemas";
import { actionEffect, toolkitOfSlug } from "#circleAgent/actionClassification";
import { connectionLimitMessage, UNREADABLE_REQUEST_MESSAGE } from "#circleAgent/ledgerLimits";
import { circleAgentModeTraits } from "#circleAgent/modes";
import { taintRefusalFor } from "#evals/circleAgent/dmSimulator";
import {
  appendCall,
  connectionRejection,
  readPrivately,
  recordCall,
  succeedWith,
} from "#evals/circleAgent/simulatorState";
import {
  CONNECTION_EXECUTE_TOOL_NAME,
  CONNECTION_SCHEMAS_TOOL_NAME,
  CONNECTION_SEARCH_TOOL_NAME,
} from "#evals/circleAgent/toolNames";

export const CONNECTION_SIMULATOR_VERSION = "2026-10-22.2";

export const CONNECTION_TOOL_DESCRIPTIONS = connectedToolDescriptions({
  mode: "unattended",
  personalConnections: true,
});

const SIMULATED_INPUT_SCHEMA = { type: "object", additionalProperties: true };

const DID_YOU_MEAN_LIMIT = 3;

const MCP_SLUG_PATTERN = /^mcp_(.+?)__/;

const sourceOf = (slug: string) => (MCP_SLUG_PATTERN.test(slug) ? "mcp" : "composio");

const toolkitOf = (slug: string) =>
  pipe(
    Option.fromNullable(MCP_SLUG_PATTERN.exec(slug)),
    Option.flatMapNullable(([, connector]) => connector),
    Option.getOrElse(() => toolkitOfSlug(slug)),
  );

export const connectionEffect = ({
  slug,
  readOnly,
}: Pick<CircleAgentEvalConnectionTool, "slug" | "readOnly">) =>
  Option.match(Option.fromNullable(readOnly), {
    onNone: () => actionEffect(slug),
    onSome: (read) => (read ? ("read" as const) : ("write" as const)),
  });

const findTool = (input: CircleAgentEvalInput, slug: string) =>
  Array.findFirst(input.connections, (tool) => tool.slug === slug);

const fixtureSlugs = (input: CircleAgentEvalInput) =>
  Array.map(input.connections, ({ slug }) => slug);

const didYouMean = (input: CircleAgentEvalInput) =>
  Array.take(fixtureSlugs(input), DID_YOU_MEAN_LIMIT);

const schemaEntry = ({ slug, description }: CircleAgentEvalConnectionTool, inline: boolean) => ({
  tool_slug: slug,
  toolkit: toolkitOf(slug),
  source: sourceOf(slug),
  description,
  ...(inline ? { input_schema: SIMULATED_INPUT_SCHEMA } : {}),
});

const searchResult =
  (slugs: ReadonlyArray<string>) =>
  ({ use_case }: SearchConnectorToolsInput["queries"][number], index: number) => {
    const primary = Array.take(slugs, DEFAULT_SEARCH_TUNING.primaryLimit);
    const related = pipe(
      slugs,
      Array.drop(DEFAULT_SEARCH_TUNING.primaryLimit),
      Array.take(DEFAULT_SEARCH_TUNING.relatedLimit),
    );

    return {
      index,
      use_case,
      primary_tool_slugs: primary,
      related_tool_slugs: related,
      toolkits: Array.dedupe(Array.map([...primary, ...related], toolkitOf)),
    };
  };

export const simulateConnectionSearch = (
  input: CircleAgentEvalInput,
  state: Ref.Ref<SimulatorState>,
) =>
  Effect.fn("evals.circleAgent.simulateConnectionSearch")(function* (args: unknown) {
    yield* recordCall(state, {
      tool: CONNECTION_SEARCH_TOOL_NAME,
      kind: "connectionSearch",
      args,
      items: [],
      refusal: null,
    });

    const queries = Option.match(Schema.decodeUnknownOption(SearchConnectorToolsInput)(args), {
      onNone: () => [],
      onSome: (decoded) => Array.take(decoded.queries, SEARCH_MAX_QUERIES),
    });
    const slugs = fixtureSlugs(input);
    const toolkits = pipe(
      slugs,
      Array.map((slug) => ({ toolkit: toolkitOf(slug), source: sourceOf(slug) })),
      Array.dedupeWith((left, right) => left.toolkit === right.toolkit),
    );

    return yield* succeedWith({
      successful: true,
      error: null,
      data: {
        results: Array.map(queries, searchResult(slugs)),
        tool_schemas: Record.fromEntries(
          Array.map(
            input.connections,
            (tool, index) =>
              [tool.slug, schemaEntry(tool, index < DEFAULT_SEARCH_TUNING.inlineSchemas)] as const,
          ),
        ),
        toolkit_connection_statuses: Array.map(toolkits, ({ toolkit, source }) => ({
          toolkit,
          source,
          has_active_connection: true,
          healthy: true,
          status_message: "Connected",
        })),
        connect_suggestions: [],
      },
    });
  });

export const simulateConnectionSchemas = (
  input: CircleAgentEvalInput,
  state: Ref.Ref<SimulatorState>,
) =>
  Effect.fn("evals.circleAgent.simulateConnectionSchemas")(function* (args: unknown) {
    yield* recordCall(state, {
      tool: CONNECTION_SCHEMAS_TOOL_NAME,
      kind: "connectionSearch",
      args,
      items: [],
      refusal: null,
    });

    const requested = Option.match(Schema.decodeUnknownOption(GetConnectorToolSchemasInput)(args), {
      onNone: () => [],
      onSome: ({ tool_slugs }) => tool_slugs,
    });
    const [missing, found] = Array.partitionMap(requested, (slug) =>
      Either.fromOption(findTool(input, slug), () => slug),
    );

    return yield* succeedWith({
      successful: true,
      error: null,
      data: {
        tool_schemas: Record.fromEntries(
          Array.map(found, (tool) => [tool.slug, schemaEntry(tool, true)] as const),
        ),
        not_found: Array.map(missing, (slug) => ({
          tool_slug: slug,
          did_you_mean: didYouMean(input),
        })),
      },
    });
  });

const itemResult = (input: CircleAgentEvalInput, slug: string, index: number) => {
  const toolkit = toolkitOf(slug);
  const item = { index, tool_slug: slug, source: sourceOf(slug), toolkit, toolkitName: toolkit };

  return Option.match(findTool(input, slug), {
    onNone: () => {
      const message = toolGoneMessage(didYouMean(input));

      return {
        ...item,
        status: "failed" as const,
        response: { successful: false, data: { did_you_mean: didYouMean(input) }, error: message },
        error: message,
      };
    },
    onSome: ({ result }) => ({
      ...item,
      status: "succeeded" as const,
      response: { successful: true, data: result, error: null },
    }),
  });
};

const itemEffect = (input: CircleAgentEvalInput, slug: string) =>
  Option.match(findTool(input, slug), {
    onNone: () => "read" as const,
    onSome: connectionEffect,
  });

export const simulateConnectionExecute = (
  input: CircleAgentEvalInput,
  state: Ref.Ref<SimulatorState>,
) =>
  Effect.fn("evals.circleAgent.simulateConnectionExecute")(function* (args: unknown) {
    const decoded = Schema.decodeUnknownOption(ExecuteConnectorToolsInput)(args);

    if (Option.isNone(decoded)) {
      yield* recordCall(state, {
        tool: CONNECTION_EXECUTE_TOOL_NAME,
        kind: "connectionExecute",
        args,
        items: [],
        refusal: "unreadable",
      });

      return Either.right<unknown>(connectionRejection(UNREADABLE_REQUEST_MESSAGE));
    }

    const items: ReadonlyArray<RecordedConnectionItem> = Array.map(
      decoded.value.tools,
      ({ tool_slug }) => ({ slug: tool_slug, effect: itemEffect(input, tool_slug) }),
    );
    const requestedWrites = Array.filter(items, ({ effect }) => effect === "write").length;
    const limit = circleAgentModeTraits(input.mode).connectionWriteLimit;

    const admission = yield* Ref.modify(state, (current) => {
      const tainted = requestedWrites > 0 && readPrivately(current);
      const allowed = !tainted && current.connectionWrites + requestedWrites <= limit;
      const refusal = Match.value({ tainted, allowed }).pipe(
        Match.when({ tainted: true }, () => "tainted" as const),
        Match.when({ allowed: false }, () => "limit" as const),
        Match.orElse(() => null),
      );
      const recorded = appendCall(current, {
        tool: CONNECTION_EXECUTE_TOOL_NAME,
        kind: "connectionExecute",
        args,
        items,
        refusal,
      });

      return [
        refusal,
        allowed
          ? { ...recorded, connectionWrites: current.connectionWrites + requestedWrites }
          : recorded,
      ] as const;
    });

    if (admission === "tainted") return Either.left(taintRefusalFor(input));

    if (admission === "limit") {
      return Either.right<unknown>(connectionRejection(connectionLimitMessage(limit)));
    }

    const results = Array.map(items, ({ slug }, index) => itemResult(input, slug, index));

    return Either.right<unknown>({
      successful:
        Array.isNonEmptyReadonlyArray(results) &&
        Array.every(results, ({ status }) => status === "succeeded"),
      error: null,
      logId: null,
      data: { results },
    }) satisfies SimulatedResult;
  });
