import { Array, Effect, Layer, Option, Redacted } from "effect";
import { McpCredentials } from "#services/mcp/oauth/credentials";

export interface FakeMcpConnection {
  readonly connectorId: string;
  readonly memberId: string;
  readonly tokens: Array.NonEmptyReadonlyArray<string>;
}

const connectionIdOf = ({ connectorId, memberId }: Omit<FakeMcpConnection, "tokens">) =>
  `connection:${connectorId}:${memberId}`;

export const makeFakeMcpCredentials = (connections: ReadonlyArray<FakeMcpConnection>) => {
  const positions = new Map(
    Array.map(connections, (connection) => [connectionIdOf(connection), 0]),
  );
  const refreshes: Array<string> = [];

  const tokenOf = (connectionId: string) =>
    Array.findFirst(connections, (connection) => connectionIdOf(connection) === connectionId).pipe(
      Option.flatMap(({ tokens }) =>
        Array.get(tokens, Math.min(positions.get(connectionId) ?? 0, tokens.length - 1)),
      ),
      Option.getOrElse(() => "unknown"),
    );

  const credentials = McpCredentials.make({
    accessToken: (connectionId) =>
      Effect.succeed({
        connectionId,
        token: Redacted.make(tokenOf(connectionId)),
        expiresAt: Option.none(),
        scopes: [],
      }),
    refreshLocked: ({ connectionId }) =>
      Effect.sync(() => {
        positions.set(connectionId, (positions.get(connectionId) ?? 0) + 1);
        refreshes.push(connectionId);

        return {
          connectionId,
          token: Redacted.make(tokenOf(connectionId)),
          expiresAt: Option.none(),
          scopes: [],
        };
      }),
    connectionFor: (key) =>
      Effect.succeed(
        Option.map(
          Array.findFirst(
            connections,
            ({ connectorId, memberId }) =>
              connectorId === key.connectorId && memberId === key.memberId,
          ),
          (connection) => ({
            connectionId: connectionIdOf(connection),
            grantedScopes: [],
            refreshFailed: false,
          }),
        ),
      ),
    authProvider: (connectionId) =>
      Effect.succeed({
        token: async () => tokenOf(connectionId),
        onUnauthorized: () => {
          positions.set(connectionId, (positions.get(connectionId) ?? 0) + 1);
          refreshes.push(connectionId);

          return Promise.resolve();
        },
      }),
  });

  return {
    layer: Layer.succeed(McpCredentials, credentials),
    refreshes: () => [...refreshes],
  };
};
