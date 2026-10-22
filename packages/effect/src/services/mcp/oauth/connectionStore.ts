import type { McpOAuthCredential } from "./schemas";
import type { McpConnectionKey, ResealMcpConnectionCredentialOptions } from "./types";
import { checkResourceAllowed, resourceUrlFromServerUrl } from "@modelcontextprotocol/client";
import { PrismaService } from "@reintersect/database";
import { Array, Clock, Effect, Option, Redacted, Schema } from "effect";
import { AppSecretsEncryption } from "#services/agentEnvironmentEncryption/appSecrets";
import {
  McpConnectionNotFoundError,
  McpConnectionReauthorizationRequiredError,
  McpOAuthStorageError,
} from "./errors";
import { McpOAuthCredentialJson } from "./schemas";

const CONNECTION_SELECT = {
  id: true,
  connectorId: true,
  memberId: true,
  grantedScopes: true,
  refreshFailedAt: true,
  connector: { select: { url: true } },
  secret: { select: { credentialEnvelope: true } },
} as const;

export const databaseUnavailable = () => new McpOAuthStorageError({ store: "Database" });

const encryptionUnavailable = () => new McpOAuthStorageError({ store: "Encryption" });

const credentialBinding = ({ connectorId, memberId }: McpConnectionKey) => ({
  purpose: "mcp-connection-credential" as const,
  subject: [connectorId, memberId],
});

export const scopesOf = (scope: string | undefined) =>
  Array.filter((scope ?? "").split(/\s+/), (token) => token.length > 0);

const sealCredential = Effect.fn("mcpOAuth.sealCredential")(function* (
  key: McpConnectionKey,
  credential: McpOAuthCredential,
) {
  const secrets = yield* AppSecretsEncryption;

  const encoded = yield* Schema.encode(McpOAuthCredentialJson)(credential).pipe(Effect.orDie);

  return yield* secrets
    .seal({ ...credentialBinding(key), value: Redacted.make(encoded) })
    .pipe(Effect.mapError(encryptionUnavailable));
});

const openCredential = Effect.fn("mcpOAuth.openCredential")(function* (
  key: McpConnectionKey,
  envelope: string,
) {
  const secrets = yield* AppSecretsEncryption;

  return yield* secrets.open({ ...credentialBinding(key), envelope }).pipe(
    Effect.flatMap((opened) => Schema.decode(McpOAuthCredentialJson)(Redacted.value(opened))),
    Effect.option,
  );
});

export const resealMcpConnectionCredential = Effect.fn("mcpOAuth.resealCredential")(function* ({
  envelope,
  ...key
}: ResealMcpConnectionCredentialOptions) {
  const secrets = yield* AppSecretsEncryption;

  return yield* secrets.reseal({ ...credentialBinding(key), envelope });
});

export const loadConnectionCredential = Effect.fn("mcpOAuth.loadConnectionCredential")(function* (
  connectionId: string,
) {
  const db = yield* PrismaService;

  const connection = yield* db.mcpConnection
    .findUnique({ where: { id: connectionId }, select: CONNECTION_SELECT })
    .pipe(
      Effect.mapError(databaseUnavailable),
      Effect.flatMap(Option.fromNullable),
      Effect.catchTag("NoSuchElementException", () =>
        Effect.fail(new McpConnectionNotFoundError({ connectionId })),
      ),
    );

  const reauthorize = (reason: "ResourceChanged" | "CredentialUnreadable") =>
    new McpConnectionReauthorizationRequiredError({ connectionId, reason });

  const opened = yield* Effect.transposeMapOption(
    Option.fromNullable(connection.secret),
    ({ credentialEnvelope }) => openCredential(connection, credentialEnvelope),
  );
  const credential = yield* Option.flatten(opened).pipe(
    Option.match({
      onNone: () => Effect.fail(reauthorize("CredentialUnreadable")),
      onSome: Effect.succeed,
    }),
  );

  const allowed = checkResourceAllowed({
    requestedResource: resourceUrlFromServerUrl(connection.connector.url),
    configuredResource: credential.resource,
  });

  if (!allowed) return yield* reauthorize("ResourceChanged");

  return { connection, credential };
});

export type LoadedConnectionCredential = Effect.Effect.Success<
  ReturnType<typeof loadConnectionCredential>
>;

export interface PersistCredentialOptions extends McpConnectionKey {
  readonly credential: McpOAuthCredential;
}

export const persistCredential = Effect.fn("mcpOAuth.persistCredential")(function* ({
  connectorId,
  memberId,
  credential,
}: PersistCredentialOptions) {
  const db = yield* PrismaService;

  const credentialEnvelope = yield* sealCredential({ connectorId, memberId }, credential);
  const health = {
    grantedScopes: scopesOf(credential.scope),
    tokenExpiresAt: Option.fromNullable(credential.expiresAt).pipe(
      Option.map((expiresAt) => new Date(expiresAt)),
      Option.getOrNull,
    ),
    refreshFailedAt: null,
  };

  return yield* db.mcpConnection
    .upsert({
      where: { connectorId_memberId: { connectorId, memberId } },
      create: { connectorId, memberId, ...health, secret: { create: { credentialEnvelope } } },
      update: {
        ...health,
        secret: { upsert: { create: { credentialEnvelope }, update: { credentialEnvelope } } },
      },
      select: { id: true },
    })
    .pipe(Effect.mapError(databaseUnavailable));
});

export const markRefreshFailed = Effect.fn("mcpOAuth.markRefreshFailed")(function* (
  connectionId: string,
) {
  const db = yield* PrismaService;

  const now = yield* Clock.currentTimeMillis;

  yield* db.mcpConnection
    .updateMany({
      where: { id: connectionId, refreshFailedAt: null },
      data: { refreshFailedAt: new Date(now) },
    })
    .pipe(Effect.mapError(databaseUnavailable));
});
