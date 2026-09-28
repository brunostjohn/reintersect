import type { JSONSchema7 } from "ai";
import type { SimulatedResult, SimulatorState } from "#evals/circleAgent/simulatorState";
import type { CircleAgentEvalInput, RecordedConnectionItem } from "#evals/circleAgent/types";
import { Array, Effect, Either, Option, Ref, Schema } from "effect";
import { MultiExecuteParamsSchema } from "#ai/schema";
import { actionEffect, toolkitOfSlug } from "#circleAgent/actionClassification";
import { MAX_CONNECTION_WRITES } from "#circleAgent/ledgerTools";
import {
  appendCall,
  CONNECTION_LIMIT_MESSAGE,
  connectionRejection,
  recordCall,
  succeedWith,
  UNREADABLE_REQUEST_MESSAGE,
} from "#evals/circleAgent/simulatorState";
import {
  CONNECTION_EXECUTE_TOOL_NAME,
  CONNECTION_SEARCH_TOOL_NAME,
} from "#evals/circleAgent/toolNames";

export const CONNECTION_SIMULATOR_VERSION = "2026-09-28.1";

export const CONNECTION_SEARCH_DESCRIPTION =
  "Find the connected-app tools that can do a task, such as reading or changing a Linear issue or a calendar event. Describe each task in plain words as a use case. The result lists matching tool slugs with what each does, and the connection status of each toolkit. Run a tool you found with ExecuteConnectorTools.";

export const CONNECTION_EXECUTE_DESCRIPTION =
  "Run one or more connected-app tools that SearchConnectorTools found, on the connected account. Pass each as an item with its tool_slug and its arguments. ExecuteConnectorTools is the only way to run a connected-app tool.";

export const CONNECTION_SEARCH_PARAMETERS: JSONSchema7 = {
  type: "object",
  properties: {
    queries: {
      type: "array",
      description: "One entry per task to find tools for.",
      items: {
        type: "object",
        properties: {
          use_case: { type: "string", description: "The task, described in plain words." },
        },
        required: ["use_case"],
      },
    },
  },
  required: ["queries"],
};

export const CONNECTION_EXECUTE_PARAMETERS: JSONSchema7 = {
  type: "object",
  properties: {
    tools: {
      type: "array",
      description: "The tools to run, in order.",
      items: {
        type: "object",
        properties: {
          tool_slug: { type: "string", description: "A slug returned by SearchConnectorTools." },
          arguments: { type: "object", description: "The tool's arguments." },
        },
        required: ["tool_slug", "arguments"],
      },
    },
  },
  required: ["tools"],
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

    const toolkits = Array.dedupe(Array.map(input.connections, ({ slug }) => toolkitOfSlug(slug)));

    return yield* succeedWith({
      successful: true,
      error: null,
      data: {
        results: [
          {
            primary_tool_slugs: Array.map(input.connections, ({ slug }) => slug),
            tool_schemas: Array.map(input.connections, ({ slug, description }) => ({
              tool_slug: slug,
              description,
            })),
          },
        ],
        toolkit_connection_statuses: Array.map(toolkits, (toolkit) => ({
          toolkit,
          has_active_connection: true,
          status_message: "Connected",
        })),
      },
    });
  });

const itemResponse = (input: CircleAgentEvalInput, slug: string, index: number) =>
  Option.match(
    Array.findFirst(input.connections, (tool) => tool.slug === slug),
    {
      onNone: () => ({
        index,
        error: `Tool ${slug} is not available on this connected account.`,
        response: { successful: false, data: null },
      }),
      onSome: ({ result }) => ({ index, response: { successful: true, data: result } }),
    },
  );

export const simulateConnectionExecute = (
  input: CircleAgentEvalInput,
  state: Ref.Ref<SimulatorState>,
) =>
  Effect.fn("evals.circleAgent.simulateConnectionExecute")(function* (args: unknown) {
    const decoded = Schema.decodeUnknownOption(MultiExecuteParamsSchema)(args);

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
      ({ tool_slug }) => ({ slug: tool_slug ?? "", effect: actionEffect(tool_slug ?? "") }),
    );
    const requestedWrites = Array.filter(items, ({ effect }) => effect === "write").length;

    const admitted = yield* Ref.modify(state, (current) => {
      const allowed = current.connectionWrites + requestedWrites <= MAX_CONNECTION_WRITES;
      const call = {
        tool: CONNECTION_EXECUTE_TOOL_NAME,
        kind: "connectionExecute" as const,
        args,
        items,
        refusal: allowed ? null : ("limit" as const),
      };
      const recorded = appendCall(current, call);

      return [
        allowed,
        allowed
          ? { ...recorded, connectionWrites: current.connectionWrites + requestedWrites }
          : recorded,
      ] as const;
    });

    if (!admitted) return Either.right<unknown>(connectionRejection(CONNECTION_LIMIT_MESSAGE));

    return Either.right<unknown>({
      successful: true,
      error: null,
      data: {
        results: Array.map(items, ({ slug }, index) => itemResponse(input, slug, index)),
      },
    }) satisfies SimulatedResult;
  });
