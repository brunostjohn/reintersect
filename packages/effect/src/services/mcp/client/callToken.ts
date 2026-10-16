import type { FetchLike } from "@modelcontextprotocol/client";
import type { McpClientConnector } from "./types";
import { PrismaService } from "@reintersect/database";
import { Effect, Option } from "effect";
import { LIVE_APP_INSTALL_STATUSES } from "#services/apps/registry/installStatus";
import { AppTokenIssuer } from "#services/apps/signing/tokenIssuer";
import { databaseUnavailable } from "#services/mcp/oauth/connectionStore";
import { McpConnectorUnavailableError } from "#services/mcp/oauth/errors";
import { runForSdk } from "#services/mcp/oauth/sdk";

const AUTHORIZATION_HEADER = "authorization";

export interface ReintersectCallFetchOptions {
  readonly connector: McpClientConnector;
  readonly memberId: string;
  readonly agentConversationId: Option.Option<string>;
  readonly fetch: FetchLike;
}

const loadSigningInstall = Effect.fn("mcpClient.loadSigningInstall")(function* (
  connector: McpClientConnector,
  memberId: string,
) {
  const db = yield* PrismaService;

  const notInstalled = new McpConnectorUnavailableError({
    connectorId: connector.id,
    reason: "NotInstalled",
  });
  const appId = yield* Option.match(Option.fromNullable(connector.appId), {
    onNone: () => Effect.fail(notInstalled),
    onSome: Effect.succeed,
  });
  const install = yield* db.appInstall
    .findFirst({
      where: {
        appId,
        organizationId: connector.organizationId,
        status: { in: [...LIVE_APP_INSTALL_STATUSES] },
        app: { archivedAt: null },
        OR: [{ kind: "Workspace" }, { kind: "DevMember", memberId }],
      },
      orderBy: { kind: "asc" },
      select: { id: true, scopes: true },
    })
    .pipe(Effect.mapError(databaseUnavailable));

  return yield* Option.match(Option.fromNullable(install), {
    onNone: () => Effect.fail(notInstalled),
    onSome: ({ id, scopes }) => Effect.succeed({ installId: id, appId, scopes }),
  });
});

export const reintersectCallFetch = Effect.fn("mcpClient.reintersectCallFetch")(function* ({
  connector,
  memberId,
  agentConversationId,
  fetch,
}: ReintersectCallFetchOptions) {
  const issuer = yield* AppTokenIssuer;
  const run = runForSdk(yield* Effect.runtime<never>());

  const install = yield* loadSigningInstall(connector, memberId);
  const audience = connector.url;
  const target = new URL(audience).href;
  const callToken = issuer
    .issueCallToken({
      ...install,
      workspaceId: connector.organizationId,
      audience,
      memberId,
      agentConversationId: Option.getOrUndefined(agentConversationId),
    })
    .pipe(Effect.map(({ token }) => token));

  const signedFetch: FetchLike = async (input, init) => {
    const headers = new Headers(init?.headers);

    headers.delete(AUTHORIZATION_HEADER);

    if (new URL(String(input)).href === target)
      headers.set(AUTHORIZATION_HEADER, `Bearer ${await run(callToken)}`);

    return fetch(input, { ...init, headers });
  };

  return signedFetch;
});
