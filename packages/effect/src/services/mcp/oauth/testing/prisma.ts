import { PrismaService } from "@reintersect/database";
import { Effect, Layer } from "effect";

export interface FixtureConnector {
  readonly id: string;
  readonly organizationId: string;
  readonly url: string;
  readonly appId: string | null;
  readonly issuer: string | null;
  readonly status: "Active" | "AwaitingReconsent" | "Disabled";
  readonly registrationMode: "Static" | "Cimd" | "Dcr" | "ReintersectAuth";
  readonly staticClientId: string | null;
  readonly staticClientSecretEnvelope: string | null;
}

export interface FixtureConnection {
  readonly id: string;
  readonly connectorId: string;
  readonly memberId: string;
  readonly grantedScopes: ReadonlyArray<string>;
  readonly tokenExpiresAt: Date | null;
  readonly refreshFailedAt: Date | null;
  readonly credentialEnvelope: string | null;
}

export interface FixtureRegistration {
  readonly issuer: string;
  readonly clientId: string;
  readonly clientSecretEnvelope: string | null;
  readonly expiresAt: Date | null;
  readonly createdAt: Date;
}

interface RegistrationKey {
  readonly issuer: string;
  readonly clientId: string;
}

interface ReusableRegistrationWhere {
  readonly issuer: string;
  readonly OR: readonly [
    { readonly expiresAt: null },
    { readonly expiresAt: { readonly gt: Date } },
  ];
}

interface RegistrationUpsertArgs {
  readonly where: { readonly issuer_clientId: RegistrationKey };
  readonly update: Pick<FixtureRegistration, "clientSecretEnvelope" | "expiresAt">;
}

interface ConnectionWhere {
  readonly id?: string;
  readonly connectorId_memberId?: { readonly connectorId: string; readonly memberId: string };
}

interface ConnectionWrite {
  readonly grantedScopes: ReadonlyArray<string>;
  readonly tokenExpiresAt: Date | null;
  readonly refreshFailedAt: Date | null;
  readonly secret: {
    readonly create?: { readonly credentialEnvelope: string };
    readonly upsert?: { readonly update: { readonly credentialEnvelope: string } };
  };
}

interface ConnectionUpsertArgs {
  readonly where: ConnectionWhere;
  readonly create: ConnectionWrite & { readonly connectorId: string; readonly memberId: string };
  readonly update: ConnectionWrite;
}

export const makeMcpOAuthPrismaFixture = (initialConnectors: ReadonlyArray<FixtureConnector>) => {
  const connectors = [...initialConnectors];
  const connections = new Map<string, FixtureConnection>();
  const registrations = new Map<string, FixtureRegistration>();
  const registrationKey = ({ issuer, clientId }: RegistrationKey) => `${issuer} ${clientId}`;
  const connectorOf = (id: string) => connectors.find((connector) => connector.id === id);
  const findConnection = (where: ConnectionWhere) =>
    [...connections.values()].find((connection) =>
      where.id === undefined
        ? connection.connectorId === where.connectorId_memberId?.connectorId &&
          connection.memberId === where.connectorId_memberId?.memberId
        : connection.id === where.id,
    );
  const withRelations = (connection: FixtureConnection) => ({
    ...connection,
    connector: { url: connectorOf(connection.connectorId)?.url ?? "" },
    secret:
      connection.credentialEnvelope === null
        ? null
        : { credentialEnvelope: connection.credentialEnvelope },
  });

  const prisma = {
    mcpConnector: {
      findFirst: ({ where }: { where: { id: string; organizationId: string } }) =>
        Effect.sync(
          () =>
            connectors.find(
              (connector) =>
                connector.id === where.id && connector.organizationId === where.organizationId,
            ) ?? null,
        ),
    },
    mcpConnectorSecret: {
      findUnique: ({ where }: { where: { connectorId: string } }) =>
        Effect.sync(() => {
          const connector = connectorOf(where.connectorId);

          return connector === undefined
            ? null
            : { staticClientSecretEnvelope: connector.staticClientSecretEnvelope };
        }),
    },
    mcpConnection: {
      findUnique: ({ where }: { where: ConnectionWhere }) =>
        Effect.sync(() => {
          const connection = findConnection(where);

          return connection === undefined ? null : withRelations(connection);
        }),
      upsert: ({ where, create, update }: ConnectionUpsertArgs) =>
        Effect.sync(() => {
          const existing = findConnection(where);
          const id = existing?.id ?? `conn_${connections.size + 1}`;
          const write = existing === undefined ? create : update;
          const credentialEnvelope =
            write.secret.create?.credentialEnvelope ??
            write.secret.upsert?.update.credentialEnvelope ??
            null;

          connections.set(id, {
            id,
            connectorId: existing?.connectorId ?? create.connectorId,
            memberId: existing?.memberId ?? create.memberId,
            grantedScopes: write.grantedScopes,
            tokenExpiresAt: write.tokenExpiresAt,
            refreshFailedAt: write.refreshFailedAt,
            credentialEnvelope,
          });

          return { id };
        }),
      updateMany: ({ where, data }: { where: { id: string }; data: { refreshFailedAt: Date } }) =>
        Effect.sync(() => {
          const connection = connections.get(where.id);

          if (connection === undefined || connection.refreshFailedAt !== null) return { count: 0 };

          connections.set(where.id, { ...connection, refreshFailedAt: data.refreshFailedAt });

          return { count: 1 };
        }),
    },
    mcpClientRegistration: {
      findFirst: ({ where }: { where: ReusableRegistrationWhere }) =>
        Effect.sync(
          () =>
            [...registrations.values()]
              .filter(
                ({ issuer, expiresAt }) =>
                  issuer === where.issuer &&
                  (expiresAt === null || expiresAt > where.OR[1].expiresAt.gt),
              )
              .sort((left, right) => right.createdAt.getTime() - left.createdAt.getTime())[0] ??
            null,
        ),
      findUnique: ({ where }: { where: { issuer_clientId: RegistrationKey } }) =>
        Effect.sync(() => registrations.get(registrationKey(where.issuer_clientId)) ?? null),
      upsert: ({ where, update }: RegistrationUpsertArgs) =>
        Effect.sync(() => {
          const key = registrationKey(where.issuer_clientId);

          registrations.set(key, {
            ...where.issuer_clientId,
            ...update,
            createdAt: registrations.get(key)?.createdAt ?? new Date(),
          });

          return where.issuer_clientId;
        }),
      deleteMany: ({ where }: { where: RegistrationKey }) =>
        Effect.sync(() => ({ count: registrations.delete(registrationKey(where)) ? 1 : 0 })),
    },
  };

  const updateRegistration = (clientId: string, patch: Partial<FixtureRegistration>) => {
    for (const [key, registration] of registrations)
      if (registration.clientId === clientId) registrations.set(key, { ...registration, ...patch });
  };

  return {
    layer: Layer.succeed(PrismaService, prisma as unknown as PrismaService),
    connections: () => [...connections.values()],
    registrations: () => [...registrations.values()],
    replaceCredential: (connectionId: string, credentialEnvelope: string) => {
      const connection = connections.get(connectionId);

      if (connection !== undefined)
        connections.set(connectionId, { ...connection, credentialEnvelope });
    },
    moveConnector: (connectorId: string, url: string) => {
      const index = connectors.findIndex(({ id }) => id === connectorId);
      const connector = connectors[index];

      if (connector !== undefined) connectors[index] = { ...connector, url };
    },
    expireRegistration: (clientId: string, expiresAt: Date) =>
      updateRegistration(clientId, { expiresAt }),
    replaceRegistrationSecret: (clientId: string, clientSecretEnvelope: string) =>
      updateRegistration(clientId, { clientSecretEnvelope }),
  };
};
