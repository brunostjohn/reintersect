import type { JsonRpcMessage, McpSession } from "#mcp/types";
import { HttpServerRequest } from "@effect/platform";
import { decodeSessionId, encodeSessionId, MCP_SESSION_HEADER, newSessionId } from "@posthog/mcp";
import { Array, Effect, Option } from "effect";

export const resolveSession = Effect.fn("mcp.resolveSession")(function* (
  messages: ReadonlyArray<JsonRpcMessage>,
) {
  const request = yield* HttpServerRequest.HttpServerRequest;

  const carried = Option.fromNullable(request.headers[MCP_SESSION_HEADER]).pipe(
    Option.bindTo("token"),
    Option.bind("payload", ({ token }) => Option.fromNullable(decodeSessionId(token))),
  );

  if (Option.isSome(carried)) {
    const { payload, token } = carried.value;

    return Option.some<McpSession>({
      token,
      sessionId: payload.sessionId,
      clientName: payload.clientName ?? null,
      clientVersion: payload.clientVersion ?? null,
      minted: false,
    });
  }

  const initialize = Array.findFirst(messages, (message) => message.method === "initialize");

  if (Option.isNone(initialize)) {
    return Option.none<McpSession>();
  }

  const sessionId = yield* Effect.sync(newSessionId);
  const clientInfo = initialize.value.params?.clientInfo;

  return Option.some<McpSession>({
    token: encodeSessionId({
      sessionId,
      clientName: clientInfo?.name,
      clientVersion: clientInfo?.version,
      protocolVersion: initialize.value.params?.protocolVersion ?? clientInfo?.protocolVersion,
    }),
    sessionId,
    clientName: clientInfo?.name ?? null,
    clientVersion: clientInfo?.version ?? null,
    minted: true,
  });
});
