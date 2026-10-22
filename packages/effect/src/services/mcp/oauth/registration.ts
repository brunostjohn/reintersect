import type { McpOAuthRegistrationFailure } from "./errors";
import type { AuthorizationServerSnapshot } from "./schemas";
import type { McpAuthorizationDiscovery } from "./types";
import { registerClient } from "@modelcontextprotocol/client";
import { PrismaService } from "@reintersect/database";
import { Array, Clock, Duration, Effect, Option, Redacted } from "effect";
import { AppSecretsEncryption } from "#services/agentEnvironmentEncryption/appSecrets";
import { McpOAuthClient } from "./clientIdentity";
import { databaseUnavailable } from "./connectionStore";
import { MCP_OAUTH_REGISTRATION_RENEWAL } from "./constants";
import { McpOAuthEgress } from "./egress";
import { McpOAuthRegistrationError, McpOAuthStorageError } from "./errors";
import { registrationLockKey, withMcpOAuthLock } from "./lock";
import { McpClientRefSchema } from "./schemas";
import { callOAuthSdk } from "./sdk";
import { registrationClientSecretBinding } from "./secretBindings";

const DYNAMIC_AUTH_METHODS = ["client_secret_basic", "client_secret_post", "none"];

const DEFAULT_DYNAMIC_AUTH_METHOD = "client_secret_basic";

export const registrationFailed = (reason: McpOAuthRegistrationFailure) =>
  new McpOAuthRegistrationError({ reason });

const dynamicAuthMethod = (supported: ReadonlyArray<string> | undefined) =>
  Option.fromNullable(supported).pipe(
    Option.flatMap((methods) =>
      Array.findFirst(DYNAMIC_AUTH_METHODS, (method) => methods.includes(method)),
    ),
    Option.getOrElse(() => DEFAULT_DYNAMIC_AUTH_METHOD),
  );

export const registrationModeOf = (server: AuthorizationServerSnapshot) =>
  Option.firstSomeOf([
    Option.liftPredicate(
      "Cimd" as const,
      () => server.client_id_metadata_document_supported === true,
    ),
    Option.liftPredicate("Dcr" as const, () => server.registration_endpoint !== undefined),
  ]);

const findReusableRegistration = Effect.fn("mcpOAuth.findReusableRegistration")(function* (
  issuer: string,
) {
  const db = yield* PrismaService;

  const renewBefore =
    (yield* Clock.currentTimeMillis) + Duration.toMillis(MCP_OAUTH_REGISTRATION_RENEWAL);

  const registration = yield* db.mcpClientRegistration
    .findFirst({
      where: {
        issuer,
        OR: [{ expiresAt: null }, { expiresAt: { gt: new Date(renewBefore) } }],
      },
      orderBy: { createdAt: "desc" },
      select: { clientId: true },
    })
    .pipe(Effect.mapError(databaseUnavailable));

  return Option.map(Option.fromNullable(registration), ({ clientId }) => clientId);
});

const registerDynamicClient = Effect.fn("mcpOAuth.registerDynamicClient")(function* (
  discovery: McpAuthorizationDiscovery,
) {
  const db = yield* PrismaService;
  const identity = yield* McpOAuthClient;
  const egress = yield* McpOAuthEgress;
  const secrets = yield* AppSecretsEncryption;

  const server = discovery.authorizationServer;

  const registered = yield* callOAuthSdk("mcpOAuth.registerClient", () =>
    registerClient(discovery.authorizationServerUrl, {
      metadata: server,
      clientMetadata: identity.registrationMetadata(
        dynamicAuthMethod(server.token_endpoint_auth_methods_supported),
      ),
      fetchFn: egress.fetch,
    }),
  ).pipe(
    Effect.mapError(({ kind }) =>
      registrationFailed(kind === "Rejected" ? "Rejected" : "Unreachable"),
    ),
  );

  const clientSecretEnvelope = yield* Effect.transposeMapOption(
    Option.fromNullable(registered.client_secret),
    (secret) =>
      secrets.seal({
        ...registrationClientSecretBinding(server.issuer, registered.client_id),
        value: Redacted.make(secret),
      }),
  ).pipe(Effect.mapError(() => new McpOAuthStorageError({ store: "Encryption" })));
  const expiresAt = Option.fromNullable(registered.client_secret_expires_at).pipe(
    Option.filter((seconds) => seconds > 0),
    Option.map((seconds) => new Date(seconds * 1000)),
    Option.getOrNull,
  );
  const key = { issuer: server.issuer, clientId: registered.client_id };
  const fields = { clientSecretEnvelope: Option.getOrNull(clientSecretEnvelope), expiresAt };

  yield* db.mcpClientRegistration
    .upsert({ where: { issuer_clientId: key }, create: { ...key, ...fields }, update: fields })
    .pipe(Effect.mapError(databaseUnavailable));

  return registered.client_id;
});

const ensureDynamicRegistration = Effect.fn("mcpOAuth.ensureDynamicRegistration")(function* (
  discovery: McpAuthorizationDiscovery,
) {
  const { issuer } = discovery.authorizationServer;

  const reusable = yield* findReusableRegistration(issuer);

  if (Option.isSome(reusable)) return reusable.value;

  return yield* withMcpOAuthLock(
    registrationLockKey(issuer),
    Effect.flatMap(
      findReusableRegistration(issuer),
      Option.match({ onNone: () => registerDynamicClient(discovery), onSome: Effect.succeed }),
    ),
  ).pipe(
    Effect.catchTag("McpOAuthLockTimeout", () => Effect.fail(registrationFailed("Unreachable"))),
  );
});

export interface ResolveClientOptions {
  readonly connector: {
    readonly staticClientId: string | null;
    readonly registrationMode: string;
  };
  readonly discovery: McpAuthorizationDiscovery;
}

export const resolveClient = Effect.fn("mcpOAuth.resolveClient")(function* ({
  connector,
  discovery,
}: ResolveClientOptions) {
  const identity = yield* McpOAuthClient;

  if (connector.staticClientId !== null)
    return McpClientRefSchema.make({ mode: "Static", clientId: connector.staticClientId });
  if (connector.registrationMode === "Static")
    return yield* registrationFailed("StaticClientMissing");

  const mode = yield* registrationModeOf(discovery.authorizationServer).pipe(
    Option.match({
      onNone: () => Effect.fail(registrationFailed("Unsupported")),
      onSome: Effect.succeed,
    }),
  );

  if (mode === "Cimd")
    return McpClientRefSchema.make({ mode, clientId: identity.clientMetadataUrl });

  const clientId = yield* ensureDynamicRegistration(discovery);

  return McpClientRefSchema.make({ mode, clientId });
});
