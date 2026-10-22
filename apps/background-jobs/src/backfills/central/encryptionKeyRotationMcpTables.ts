import type { BackfillWorkspaceFilter, SealedRowsPage, SealedTable } from "./types";
import { PrismaService } from "@reintersect/database";
import {
  resealMcpConnectionCredential,
  resealMcpConnectorClientSecret,
  resealMcpRegistrationClientSecret,
} from "@reintersect/effect/services";
import { Effect } from "effect";
import {
  APP_ENCRYPTION_KEY,
  afterRow,
  appSealedRow,
  inWorkspaces,
  resealOptional,
  rotateSealedRows,
  SEALED_ROWS_PER_STEP,
} from "./encryptionKeyRotationRows";

const connectorSecretWhere = (workspaces: BackfillWorkspaceFilter) => ({
  staticClientSecretEnvelope: { not: null },
  ...inWorkspaces(workspaces, (organizationId) => ({ connector: { organizationId } })),
});

const connectionSecretWhere = (workspaces: BackfillWorkspaceFilter) =>
  inWorkspaces(workspaces, (organizationId) => ({
    connection: { connector: { organizationId } },
  }));

const REGISTRATION_SECRET_WHERE = { clientSecretEnvelope: { not: null } };

export const McpConnectorClientSecrets = {
  table: "McpConnectorSecret",
  key: APP_ENCRYPTION_KEY,
  global: false,
  count: Effect.fn("backfills.encryptionKeyRotation.mcpConnectorClientSecrets.count")(function* (
    workspaces: BackfillWorkspaceFilter,
  ) {
    const db = yield* PrismaService;

    return yield* db.mcpConnectorSecret.count({ where: connectorSecretWhere(workspaces) });
  }),
  step: Effect.fn("backfills.encryptionKeyRotation.mcpConnectorClientSecrets.step")(function* (
    page: SealedRowsPage,
  ) {
    const db = yield* PrismaService;

    const rows = yield* db.mcpConnectorSecret.findMany({
      where: { ...connectorSecretWhere(page.workspaces), connectorId: afterRow(page.after) },
      select: { connectorId: true, staticClientSecretEnvelope: true },
      orderBy: { connectorId: "asc" },
      take: SEALED_ROWS_PER_STEP,
    });

    return yield* rotateSealedRows({
      table: "McpConnectorSecret",
      rows,
      id: ({ connectorId }) => connectorId,
      rotate: (row) =>
        appSealedRow({
          reseal: resealOptional(row.staticClientSecretEnvelope, (envelope) =>
            resealMcpConnectorClientSecret({ connectorId: row.connectorId, envelope }),
          ),
          write: (staticClientSecretEnvelope) =>
            db.mcpConnectorSecret.updateMany({
              where: {
                connectorId: row.connectorId,
                staticClientSecretEnvelope: row.staticClientSecretEnvelope,
              },
              data: { staticClientSecretEnvelope },
            }),
        }),
    });
  }),
} satisfies SealedTable;

export const McpConnectionCredentials = {
  table: "McpConnectionSecret",
  key: APP_ENCRYPTION_KEY,
  global: false,
  count: Effect.fn("backfills.encryptionKeyRotation.mcpConnectionCredentials.count")(function* (
    workspaces: BackfillWorkspaceFilter,
  ) {
    const db = yield* PrismaService;

    return yield* db.mcpConnectionSecret.count({ where: connectionSecretWhere(workspaces) });
  }),
  step: Effect.fn("backfills.encryptionKeyRotation.mcpConnectionCredentials.step")(function* (
    page: SealedRowsPage,
  ) {
    const db = yield* PrismaService;

    const rows = yield* db.mcpConnectionSecret.findMany({
      where: { ...connectionSecretWhere(page.workspaces), connectionId: afterRow(page.after) },
      select: {
        connectionId: true,
        credentialEnvelope: true,
        connection: { select: { connectorId: true, memberId: true } },
      },
      orderBy: { connectionId: "asc" },
      take: SEALED_ROWS_PER_STEP,
    });

    return yield* rotateSealedRows({
      table: "McpConnectionSecret",
      rows,
      id: ({ connectionId }) => connectionId,
      rotate: (row) =>
        appSealedRow({
          reseal: resealMcpConnectionCredential({
            connectorId: row.connection.connectorId,
            memberId: row.connection.memberId,
            envelope: row.credentialEnvelope,
          }),
          write: (credentialEnvelope) =>
            db.mcpConnectionSecret.updateMany({
              where: { connectionId: row.connectionId, credentialEnvelope: row.credentialEnvelope },
              data: { credentialEnvelope },
            }),
        }),
    });
  }),
} satisfies SealedTable;

export const McpClientRegistrations = {
  table: "McpClientRegistration",
  key: APP_ENCRYPTION_KEY,
  global: true,
  count: Effect.fn("backfills.encryptionKeyRotation.mcpClientRegistrations.count")(function* (
    _workspaces: BackfillWorkspaceFilter,
  ) {
    const db = yield* PrismaService;

    return yield* db.mcpClientRegistration.count({ where: REGISTRATION_SECRET_WHERE });
  }),
  step: Effect.fn("backfills.encryptionKeyRotation.mcpClientRegistrations.step")(function* (
    page: SealedRowsPage,
  ) {
    const db = yield* PrismaService;

    const rows = yield* db.mcpClientRegistration.findMany({
      where: { ...REGISTRATION_SECRET_WHERE, id: afterRow(page.after) },
      select: { id: true, issuer: true, clientId: true, clientSecretEnvelope: true },
      orderBy: { id: "asc" },
      take: SEALED_ROWS_PER_STEP,
    });

    return yield* rotateSealedRows({
      table: "McpClientRegistration",
      rows,
      id: ({ id }) => id,
      rotate: (row) =>
        appSealedRow({
          reseal: resealOptional(row.clientSecretEnvelope, (envelope) =>
            resealMcpRegistrationClientSecret({
              issuer: row.issuer,
              clientId: row.clientId,
              envelope,
            }),
          ),
          write: (clientSecretEnvelope) =>
            db.mcpClientRegistration.updateMany({
              where: { id: row.id, clientSecretEnvelope: row.clientSecretEnvelope },
              data: { clientSecretEnvelope },
            }),
        }),
    });
  }),
} satisfies SealedTable;
