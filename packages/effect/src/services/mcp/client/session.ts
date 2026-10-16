import type { McpSnapshotTool } from "./schemas";
import type { McpClientConnection } from "./transport";
import type {
  McpCallToolOptions,
  McpClientConnector,
  McpClientTarget,
  McpSessionOptions,
} from "./types";
import { isInputRequiredResult, isSpecType } from "@modelcontextprotocol/client";
import { Array, Data, Duration, Effect, Option, Predicate, RcMap } from "effect";
import { McpCredentials } from "#services/mcp/oauth/credentials";
import { McpConnectorUnavailableError } from "#services/mcp/oauth/errors";
import { reintersectCallFetch } from "./callToken";
import { loadClientConnector } from "./connector";
import { MCP_CALL_TOOL_TIMEOUT, MCP_LIST_TOOLS_TIMEOUT } from "./constants";
import { McpClientEgress } from "./egress";
import { McpUnauthorizedError } from "./errors";
import { callMcpSdk, callMcpTool } from "./failures";
import { inputRequiredError } from "./inputRequired";
import { connectMcpClient } from "./transport";

const CONNECTION_KEEPING_TAGS = ["McpToolNotFoundError", "McpInputRequiredError"] as const;

const toolDefinitionOf = ({
  name,
  title,
  description,
  inputSchema,
  outputSchema,
  annotations,
}: McpSnapshotTool) =>
  Option.getOrUndefined(
    Option.liftPredicate(
      { name, title, description, inputSchema, outputSchema, annotations },
      isSpecType.Tool,
    ),
  );

const connectionKey = ({ connectorId, memberId }: McpClientTarget) =>
  Data.struct({ connectorId, memberId });

type ConnectionKey = ReturnType<typeof connectionKey>;

export const openMcpSession = Effect.fn("mcpClient.openSession")(function* (
  sessionOptions: McpSessionOptions = {},
) {
  const credentials = yield* McpCredentials;
  const egress = yield* McpClientEgress;

  const negotiation = sessionOptions.negotiation ?? "cached";
  const agentConversationId = Option.fromNullable(sessionOptions.agentConversationId);

  const memberAuthentication = (connector: McpClientConnector, memberId: string) =>
    credentials.connectionFor({ connectorId: connector.id, memberId }).pipe(
      Effect.flatMap(
        Option.match({
          onNone: () =>
            Effect.fail(
              new McpUnauthorizedError({ connectorId: connector.id, reason: "NotConnected" }),
            ),
          onSome: ({ connectionId }) => credentials.authProvider(connectionId),
        }),
      ),
      Effect.map((authProvider) => ({ authProvider, fetch: egress.fetch })),
    );

  const signedAuthentication = (connector: McpClientConnector, memberId: string) =>
    reintersectCallFetch({ connector, memberId, agentConversationId, fetch: egress.fetch }).pipe(
      Effect.map((fetch) => ({ authProvider: undefined, fetch })),
    );

  const connections = yield* RcMap.make({
    idleTimeToLive: Duration.infinity,
    lookup: ({ connectorId, memberId }: ConnectionKey) =>
      Effect.gen(function* () {
        const connector = yield* loadClientConnector(connectorId);

        if (connector.status === "Disabled")
          return yield* new McpConnectorUnavailableError({ connectorId, reason: "Disabled" });

        const authentication = yield* Effect.if(connector.registrationMode === "ReintersectAuth", {
          onTrue: () => signedAuthentication(connector, memberId),
          onFalse: () => memberAuthentication(connector, memberId),
        });

        return yield* connectMcpClient({ connector, ...authentication, negotiation });
      }),
  });

  const withConnection = <A, E>(
    target: McpClientTarget,
    use: (connection: McpClientConnection) => Effect.Effect<A, E>,
  ) => {
    const key = connectionKey(target);

    return Effect.scoped(Effect.flatMap(RcMap.get(connections, key), use)).pipe(
      Effect.tapError((error) =>
        Effect.unless(RcMap.invalidate(connections, key), () =>
          Array.some(CONNECTION_KEEPING_TAGS, (tag) => Predicate.isTagged(error, tag)),
        ),
      ),
    );
  };

  const listTools = Effect.fn("mcpClient.listTools")(function* (target: McpClientTarget) {
    yield* Effect.annotateCurrentSpan("mcp.connector_id", target.connectorId);

    return yield* withConnection(target, ({ client, era, eraProvisional, discoverResult }) =>
      callMcpSdk(target.connectorId, (signal) =>
        client.listTools(undefined, {
          signal,
          timeout: Duration.toMillis(MCP_LIST_TOOLS_TIMEOUT),
          cacheMode: "refresh",
        }),
      ).pipe(
        Effect.map((listed) => ({
          tools: listed.tools,
          ttlMs: Option.liftPredicate(listed.ttlMs, Predicate.isNumber),
          era,
          eraProvisional,
          discoverResult,
        })),
      ),
    );
  });

  const callTool = Effect.fn("mcpClient.callTool")(function* (options: McpCallToolOptions) {
    const { connectorId, tool } = options;

    yield* Effect.annotateCurrentSpan("mcp.connector_id", connectorId);
    yield* Effect.annotateCurrentSpan("mcp.tool", tool.name);

    const params = {
      name: tool.name,
      arguments: { ...options.arguments },
      ...(options.inputResponses === undefined ? {} : { inputResponses: options.inputResponses }),
      ...(options.requestState === undefined ? {} : { requestState: options.requestState }),
    };

    const result = yield* withConnection(options, ({ client }) =>
      callMcpTool({ connectorId, tool: tool.name }, (signal) =>
        client.callTool(params, {
          signal,
          timeout: Duration.toMillis(options.timeout ?? MCP_CALL_TOOL_TIMEOUT),
          toolDefinition: toolDefinitionOf(tool),
          allowInputRequired: true,
        }),
      ),
    );

    if (isInputRequiredResult(result))
      return yield* inputRequiredError({ connectorId, tool: tool.name, result });

    return result;
  });

  return { listTools, callTool };
});

export type McpClientSession = Effect.Effect.Success<ReturnType<typeof openMcpSession>>;
