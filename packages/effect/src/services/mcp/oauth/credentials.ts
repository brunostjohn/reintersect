import type { AuthProvider } from "@modelcontextprotocol/client";
import type { AppSecretsEncryption } from "#services/agentEnvironmentEncryption/appSecrets";
import type { RedisClientService } from "#services/redis";
import type { LoadedConnectionCredential } from "./connectionStore";
import type { McpConnectionKey, RefreshMcpConnectionOptions } from "./types";
import { PrismaService } from "@reintersect/database";
import { Clock, Effect, Option, Redacted, Ref } from "effect";
import { McpOAuthClient } from "./clientIdentity";
import { databaseUnavailable, loadConnectionCredential, scopesOf } from "./connectionStore";
import { McpOAuthEgress } from "./egress";
import { refreshConnection } from "./refresh";
import { runForSdk } from "./sdk";
import { isStaleCredential } from "./tokens";

const toAccessToken = ({ connection, credential }: LoadedConnectionCredential) => ({
  connectionId: connection.id,
  token: Redacted.make(credential.accessToken),
  expiresAt: Option.fromNullable(credential.expiresAt).pipe(
    Option.map((expiresAt) => new Date(expiresAt)),
  ),
  scopes: scopesOf(credential.scope),
});

export class McpCredentials extends Effect.Service<McpCredentials>()(
  "@reintersect/effect/McpCredentials",
  {
    dependencies: [McpOAuthEgress.Default, McpOAuthClient.Default],
    effect: Effect.gen(function* () {
      const context = yield* Effect.context<
        PrismaService | RedisClientService | AppSecretsEncryption | McpOAuthEgress | McpOAuthClient
      >();

      const refreshLocked = Effect.fn("McpCredentials.refreshLocked")(
        (options: RefreshMcpConnectionOptions) =>
          refreshConnection(options).pipe(Effect.map(toAccessToken)),
        Effect.provide(context),
      );

      const accessToken = Effect.fn("McpCredentials.accessToken")(function* (connectionId: string) {
        const loaded = yield* loadConnectionCredential(connectionId);

        const now = yield* Clock.currentTimeMillis;

        if (!isStaleCredential(loaded.credential, now)) return toAccessToken(loaded);

        return yield* refreshLocked({ connectionId });
      }, Effect.provide(context));

      const connectionFor = Effect.fn("McpCredentials.connectionFor")(function* ({
        connectorId,
        memberId,
      }: McpConnectionKey) {
        const db = yield* PrismaService;

        const connection = yield* db.mcpConnection
          .findUnique({
            where: { connectorId_memberId: { connectorId, memberId } },
            select: { id: true, grantedScopes: true, refreshFailedAt: true },
          })
          .pipe(Effect.mapError(databaseUnavailable));

        return Option.fromNullable(connection).pipe(
          Option.map(({ id, grantedScopes, refreshFailedAt }) => ({
            connectionId: id,
            grantedScopes,
            refreshFailed: refreshFailedAt !== null,
          })),
        );
      }, Effect.provide(context));

      const authProvider = Effect.fn("McpCredentials.authProvider")(function* (
        connectionId: string,
      ) {
        const run = runForSdk(yield* Effect.runtime<never>());
        const lastToken = yield* Ref.make(Option.none<string>());

        return {
          token: () =>
            run(
              accessToken(connectionId).pipe(
                Effect.map(({ token }) => Redacted.value(token)),
                Effect.tap((token) => Ref.set(lastToken, Option.some(token))),
              ),
            ),
          onUnauthorized: () =>
            run(
              Ref.get(lastToken).pipe(
                Effect.flatMap((rejected) =>
                  refreshLocked({ connectionId, rejectedToken: Option.getOrUndefined(rejected) }),
                ),
                Effect.asVoid,
              ),
            ),
        } satisfies AuthProvider;
      });

      return { accessToken, refreshLocked, connectionFor, authProvider };
    }),
  },
) {}
