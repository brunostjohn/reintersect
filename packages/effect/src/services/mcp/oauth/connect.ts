import type { PrismaService } from "@reintersect/database";
import type { AnalyticsService } from "#services/analytics/index";
import type { RedisClientService } from "#services/redis";
import type {
  BeginMcpConnectOptions,
  CompleteMcpConnectOptions,
  SealStaticClientSecretOptions,
} from "./types";
import { Effect } from "effect";
import { AppSecretsEncryption } from "#services/agentEnvironmentEncryption/appSecrets";
import { beginConnect } from "./beginConnect";
import { McpOAuthClient } from "./clientIdentity";
import { completeConnect } from "./completeConnect";
import { discoverAuthorization } from "./discovery";
import { McpOAuthEgress } from "./egress";
import { McpOAuthStorageError } from "./errors";
import { registrationModeOf } from "./registration";

type McpConnectContext =
  | PrismaService
  | RedisClientService
  | AppSecretsEncryption
  | AnalyticsService
  | McpOAuthEgress
  | McpOAuthClient;

export class McpConnect extends Effect.Service<McpConnect>()("@reintersect/effect/McpConnect", {
  dependencies: [McpOAuthEgress.Default, McpOAuthClient.Default],
  effect: Effect.gen(function* () {
    const identity = yield* McpOAuthClient;
    const secrets = yield* AppSecretsEncryption;
    const context = yield* Effect.context<McpConnectContext>();

    return {
      clientMetadataDocument: identity.metadataDocument,
      jwks: identity.jwks,
      begin: (options: BeginMcpConnectOptions) =>
        beginConnect(options).pipe(Effect.provide(context)),
      complete: (options: CompleteMcpConnectOptions) =>
        completeConnect(options).pipe(Effect.provide(context)),
      inspectAuthorization: Effect.fn("McpConnect.inspectAuthorization")(function* (
        serverUrl: string,
      ) {
        const discovery = yield* discoverAuthorization(serverUrl);

        return {
          issuer: discovery.authorizationServer.issuer,
          resource: discovery.resource,
          scopesSupported: discovery.scopesSupported,
          registrationMode: registrationModeOf(discovery.authorizationServer),
        };
      }, Effect.provide(context)),
      sealStaticClientSecret: Effect.fn("McpConnect.sealStaticClientSecret")(
        ({ connectorId, clientSecret }: SealStaticClientSecretOptions) =>
          secrets
            .seal({
              purpose: "mcp-connector-client-secret",
              subject: [connectorId],
              value: clientSecret,
            })
            .pipe(Effect.mapError(() => new McpOAuthStorageError({ store: "Encryption" }))),
      ),
    };
  }),
}) {}
