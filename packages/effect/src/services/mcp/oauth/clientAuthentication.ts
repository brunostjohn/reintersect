import type { AddClientAuthentication } from "@modelcontextprotocol/client";
import type { McpAuthorizationTarget } from "./schemas";
import type {
  ResealMcpConnectorClientSecretOptions,
  ResealMcpRegistrationClientSecretOptions,
} from "./types";
import { PrismaService } from "@reintersect/database";
import { Effect, Match, Option, Redacted } from "effect";
import { AppSecretsEncryption } from "#services/agentEnvironmentEncryption/appSecrets";
import { logAndIgnoreFailure } from "#utils/logAndIgnoreFailure";
import { McpOAuthClient } from "./clientIdentity";
import { databaseUnavailable } from "./connectionStore";
import { MCP_OAUTH_CLIENT_ASSERTION_TYPE } from "./constants";
import { registrationFailed } from "./registration";
import { connectorClientSecretBinding, registrationClientSecretBinding } from "./secretBindings";

const openedSecret = (secret: Option.Option<Redacted.Redacted<string>>) =>
  Option.getOrUndefined(Option.map(secret, Redacted.value));

const metadataDocumentAuthentication = Effect.fn("mcpOAuth.metadataDocumentAuthentication")(
  function* (clientId: string, audience: string) {
    const identity = yield* McpOAuthClient;

    const assertion = yield* identity.clientAssertion(audience);
    const addClientAuthentication: AddClientAuthentication = (_headers, params) => {
      params.set("client_id", clientId);
      params.set("client_assertion_type", MCP_OAUTH_CLIENT_ASSERTION_TYPE);
      params.set("client_assertion", assertion);
    };

    return { information: { client_id: clientId }, addClientAuthentication };
  },
);

const staticAuthentication = Effect.fn("mcpOAuth.staticAuthentication")(function* (
  connectorId: string,
  clientId: string,
) {
  const db = yield* PrismaService;
  const secrets = yield* AppSecretsEncryption;

  const stored = yield* db.mcpConnectorSecret
    .findUnique({ where: { connectorId }, select: { staticClientSecretEnvelope: true } })
    .pipe(Effect.mapError(databaseUnavailable));
  const secret = yield* Effect.transposeMapOption(
    Option.fromNullable(stored?.staticClientSecretEnvelope),
    (envelope) => secrets.open({ ...connectorClientSecretBinding(connectorId), envelope }),
  ).pipe(Effect.mapError(() => registrationFailed("Unreadable")));

  return {
    information: { client_id: clientId, client_secret: openedSecret(secret) },
    addClientAuthentication: undefined,
  };
});

const dynamicAuthentication = Effect.fn("mcpOAuth.dynamicAuthentication")(function* (
  issuer: string,
  clientId: string,
) {
  const db = yield* PrismaService;
  const secrets = yield* AppSecretsEncryption;

  const registration = yield* db.mcpClientRegistration
    .findUnique({
      where: { issuer_clientId: { issuer, clientId } },
      select: { clientSecretEnvelope: true },
    })
    .pipe(Effect.mapError(databaseUnavailable));

  if (registration === null) return yield* registrationFailed("Replaced");

  const secret = yield* Effect.transposeMapOption(
    Option.fromNullable(registration.clientSecretEnvelope),
    (envelope) => secrets.open({ ...registrationClientSecretBinding(issuer, clientId), envelope }),
  ).pipe(Effect.mapError(() => registrationFailed("Unreadable")));

  return {
    information: { client_id: clientId, client_secret: openedSecret(secret) },
    addClientAuthentication: undefined,
  };
});

export interface ClientAuthenticationOptions {
  readonly connectorId: string;
  readonly target: McpAuthorizationTarget;
}

export const clientAuthentication = Effect.fn("mcpOAuth.clientAuthentication")(function* ({
  connectorId,
  target,
}: ClientAuthenticationOptions) {
  const { client, authorizationServer } = target;

  return yield* Match.value(client.mode).pipe(
    Match.when("Cimd", () =>
      metadataDocumentAuthentication(client.clientId, authorizationServer.issuer),
    ),
    Match.when("Static", () => staticAuthentication(connectorId, client.clientId)),
    Match.when("Dcr", () => dynamicAuthentication(authorizationServer.issuer, client.clientId)),
    Match.exhaustive,
  );
});

export const forgetRejectedRegistration = Effect.fn("mcpOAuth.forgetRejectedRegistration")(
  function* (target: McpAuthorizationTarget) {
    const db = yield* PrismaService;

    if (target.client.mode !== "Dcr") return;

    yield* db.mcpClientRegistration
      .deleteMany({
        where: { issuer: target.authorizationServer.issuer, clientId: target.client.clientId },
      })
      .pipe(logAndIgnoreFailure({ label: "mcpOAuth.forgetRejectedRegistration" }));
  },
);

export const resealMcpConnectorClientSecret = Effect.fn("mcpOAuth.resealConnectorClientSecret")(
  function* ({ connectorId, envelope }: ResealMcpConnectorClientSecretOptions) {
    const secrets = yield* AppSecretsEncryption;

    return yield* secrets.reseal({ ...connectorClientSecretBinding(connectorId), envelope });
  },
);

export const resealMcpRegistrationClientSecret = Effect.fn(
  "mcpOAuth.resealRegistrationClientSecret",
)(function* ({ issuer, clientId, envelope }: ResealMcpRegistrationClientSecretOptions) {
  const secrets = yield* AppSecretsEncryption;

  return yield* secrets.reseal({ ...registrationClientSecretBinding(issuer, clientId), envelope });
});
