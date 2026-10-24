import type { ConnectorExecuteEnvelope } from "@reintersect/database/agentTranscript";
import type { ExecuteConnectorToolsInput } from "./toolsSchemas";
import type { ConnectedToolsHost, ConnectedToolsTurn } from "./toolsTypes";
import { tool } from "ai";
import { Array, Effect, Option, Runtime, Stream } from "effect";
import { executeConnectorTools } from "./execute";
import { executeModelEnvelope } from "./executeEnvelope";
import { executeModelOutput } from "./toolsModelOutput";
import { executeInputSchema } from "./toolsSchemas";

export type ConnectedToolExecuteServices = Stream.Stream.Context<
  ReturnType<typeof executeConnectorTools>
>;

export interface ExecuteConnectedToolsOptions {
  readonly turn: ConnectedToolsTurn;
  readonly input: ExecuteConnectorToolsInput;
  readonly toolCallId: string;
  readonly abortSignal: AbortSignal | undefined;
}

const executedStatuses = ({ data }: ConnectorExecuteEnvelope) =>
  Array.map(data.results, ({ index, tool_slug, status }) => `${index}:${tool_slug}:${status}`);

const settledFinal = (envelope: ConnectorExecuteEnvelope, host: ConnectedToolsHost) =>
  Effect.annotateCurrentSpan({
    "connected_tools.executed": executedStatuses(envelope),
    "connected_tools.successful": envelope.successful,
  }).pipe(Effect.as(host === "harness" ? executeModelEnvelope(envelope) : envelope));

export const executeConnectedTools = ({
  turn,
  input,
  toolCallId,
  abortSignal,
}: ExecuteConnectedToolsOptions) =>
  executeConnectorTools({
    actor: turn.actor,
    mode: turn.mode,
    agentKind: turn.agentKind,
    conversationId: Option.getOrUndefined(turn.conversationId),
    toolCallId,
    abortSignal,
    items: input.tools,
    codingToolsActive: turn.codingToolsActive,
    personalConnections: turn.personalConnections,
    personalAllowlist: turn.personalAllowlist,
    readOnly: turn.readOnly,
    mcpConnectors: turn.mcpConnectors,
  }).pipe(
    Stream.zipWithNext,
    Stream.mapEffect(([envelope, next]) =>
      Option.match(next, {
        onNone: () => settledFinal(envelope, turn.host),
        onSome: () => Effect.succeed(envelope),
      }),
    ),
    Stream.withSpan("ai.connectedTools.executeTool", {
      attributes: {
        "connected_tools.agent_kind": turn.agentKind,
        "connected_tools.mode": turn.mode,
        "connected_tools.requested": Array.map(input.tools, ({ tool_slug }) => tool_slug),
      },
    }),
  );

export interface ExecuteConnectorToolsToolOptions {
  readonly turn: ConnectedToolsTurn;
  readonly runtime: Runtime.Runtime<ConnectedToolExecuteServices>;
  readonly description: string;
}

const finalExecuteEnvelope = (options: ExecuteConnectedToolsOptions) =>
  executeConnectedTools(options).pipe(
    Stream.runLast,
    Effect.flatMap(
      Option.match({
        onNone: () => Effect.dieMessage("ExecuteConnectorTools finished without an output"),
        onSome: Effect.succeed,
      }),
    ),
  );

export const executeConnectorToolsTool = ({
  turn,
  runtime,
  description,
}: ExecuteConnectorToolsToolOptions) =>
  turn.mode === "attended"
    ? tool({
        description,
        inputSchema: executeInputSchema,
        execute: (input, { toolCallId, abortSignal }) =>
          executeConnectedTools({ turn, input, toolCallId, abortSignal }).pipe(
            Stream.toAsyncIterableRuntime(runtime),
          ),
        toModelOutput: executeModelOutput,
      })
    : tool({
        description,
        inputSchema: executeInputSchema,
        execute: (input, { toolCallId, abortSignal }) =>
          Runtime.runPromise(
            runtime,
            finalExecuteEnvelope({ turn, input, toolCallId, abortSignal }),
            { signal: abortSignal },
          ),
        toModelOutput: executeModelOutput,
      });
