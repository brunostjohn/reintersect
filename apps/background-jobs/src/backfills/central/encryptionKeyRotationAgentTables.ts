import type {
  BackfillWorkspaceFilter,
  SealedRowResult,
  SealedRowsPage,
  SealedTable,
} from "./types";
import { PrismaService } from "@reintersect/database";
import { AgentEnvironmentEncryption } from "@reintersect/effect/services";
import { Effect, Option } from "effect";
import {
  AGENT_ENCRYPTION_KEY,
  afterRow,
  agentSealedRow,
  changedColumns,
  inWorkspaces,
  resealOptional,
  rotateSealedRows,
  SEALED_ROWS_PER_STEP,
} from "./encryptionKeyRotationRows";

interface VariableOwner {
  readonly memberId: string | null;
  readonly organizationId: string | null;
}

const variableScope = ({ memberId, organizationId }: VariableOwner) =>
  Option.orElse(
    Option.map(Option.fromNullable(memberId), (id) => ({ type: "member" as const, id })),
    () =>
      Option.map(Option.fromNullable(organizationId), (id) => ({
        type: "organization" as const,
        id,
      })),
  );

const variableWhere = (workspaces: BackfillWorkspaceFilter) =>
  inWorkspaces(workspaces, (organizationId) => ({
    variable: { OR: [{ organizationId }, { member: { organizationId } }] },
  }));

const commandWhere = (workspaces: BackfillWorkspaceFilter) =>
  inWorkspaces(workspaces, (organizationId) => ({
    command: { sandbox: { conversation: { organizationId } } },
  }));

const chatImportWhere = (workspaces: BackfillWorkspaceFilter) => ({
  OR: [{ tokenEnvelope: { not: null } }, { botTokenEnvelope: { not: null } }],
  ...inWorkspaces(workspaces, (organizationId) => ({ import: { organizationId } })),
});

const slackInstallationWhere = (workspaces: BackfillWorkspaceFilter) =>
  inWorkspaces(workspaces, (organizationId) => ({ installation: { organizationId } }));

const discordPeerWhere = (workspaces: BackfillWorkspaceFilter) =>
  inWorkspaces(workspaces, (organizationId) => ({
    peer: { chatInstallation: { organizationId } },
  }));

export const AgentEnvironmentVariableSecrets = {
  table: "AgentEnvironmentVariableSecret",
  key: AGENT_ENCRYPTION_KEY,
  global: false,
  count: Effect.fn("backfills.encryptionKeyRotation.agentEnvironmentVariables.count")(function* (
    workspaces: BackfillWorkspaceFilter,
  ) {
    const db = yield* PrismaService;

    return yield* db.agentEnvironmentVariableSecret.count({ where: variableWhere(workspaces) });
  }),
  step: Effect.fn("backfills.encryptionKeyRotation.agentEnvironmentVariables.step")(function* (
    page: SealedRowsPage,
  ) {
    const db = yield* PrismaService;
    const encryption = yield* AgentEnvironmentEncryption;

    const rows = yield* db.agentEnvironmentVariableSecret.findMany({
      where: { ...variableWhere(page.workspaces), variableId: afterRow(page.after) },
      select: {
        variableId: true,
        encryptedValue: true,
        variable: { select: { key: true, memberId: true, organizationId: true } },
      },
      orderBy: { variableId: "asc" },
      take: SEALED_ROWS_PER_STEP,
    });

    return yield* rotateSealedRows({
      table: "AgentEnvironmentVariableSecret",
      rows,
      id: ({ variableId }) => variableId,
      rotate: (row) =>
        Option.match(variableScope(row.variable), {
          onNone: () => Effect.succeed<SealedRowResult>("unscoped"),
          onSome: (scope) =>
            agentSealedRow({
              reseal: encryption.reseal({
                variableId: row.variableId,
                scope,
                key: row.variable.key,
                envelope: row.encryptedValue,
              }),
              write: (encryptedValue) =>
                db.agentEnvironmentVariableSecret.updateMany({
                  where: { variableId: row.variableId, encryptedValue: row.encryptedValue },
                  data: { encryptedValue },
                }),
            }),
        }),
    });
  }),
} satisfies SealedTable;

export const CodingCommandEnvironments = {
  table: "MemberAgentConversationCodingCommandEnvironment",
  key: AGENT_ENCRYPTION_KEY,
  global: false,
  count: Effect.fn("backfills.encryptionKeyRotation.commandEnvironments.count")(function* (
    workspaces: BackfillWorkspaceFilter,
  ) {
    const db = yield* PrismaService;

    return yield* db.memberAgentConversationCodingCommandEnvironment.count({
      where: commandWhere(workspaces),
    });
  }),
  step: Effect.fn("backfills.encryptionKeyRotation.commandEnvironments.step")(function* (
    page: SealedRowsPage,
  ) {
    const db = yield* PrismaService;
    const encryption = yield* AgentEnvironmentEncryption;

    const rows = yield* db.memberAgentConversationCodingCommandEnvironment.findMany({
      where: { ...commandWhere(page.workspaces), id: afterRow(page.after) },
      select: { id: true, commandId: true, encryptedEnvironment: true },
      orderBy: { id: "asc" },
      take: SEALED_ROWS_PER_STEP,
    });

    return yield* rotateSealedRows({
      table: "MemberAgentConversationCodingCommandEnvironment",
      rows,
      id: ({ id }) => id,
      rotate: (row) =>
        agentSealedRow({
          reseal: encryption.resealCommandEnvironment({
            commandId: row.commandId,
            envelope: row.encryptedEnvironment,
          }),
          write: (encryptedEnvironment) =>
            db.memberAgentConversationCodingCommandEnvironment.updateMany({
              where: { id: row.id, encryptedEnvironment: row.encryptedEnvironment },
              data: { encryptedEnvironment },
            }),
        }),
    });
  }),
} satisfies SealedTable;

export const ChatImportTokens = {
  table: "ChatImportPrivate",
  key: AGENT_ENCRYPTION_KEY,
  global: false,
  count: Effect.fn("backfills.encryptionKeyRotation.chatImportTokens.count")(function* (
    workspaces: BackfillWorkspaceFilter,
  ) {
    const db = yield* PrismaService;

    return yield* db.chatImportPrivate.count({ where: chatImportWhere(workspaces) });
  }),
  step: Effect.fn("backfills.encryptionKeyRotation.chatImportTokens.step")(function* (
    page: SealedRowsPage,
  ) {
    const db = yield* PrismaService;
    const encryption = yield* AgentEnvironmentEncryption;

    const rows = yield* db.chatImportPrivate.findMany({
      where: { ...chatImportWhere(page.workspaces), importId: afterRow(page.after) },
      select: { importId: true, tokenEnvelope: true, botTokenEnvelope: true },
      orderBy: { importId: "asc" },
      take: SEALED_ROWS_PER_STEP,
    });

    return yield* rotateSealedRows({
      table: "ChatImportPrivate",
      rows,
      id: ({ importId }) => importId,
      rotate: (row) =>
        agentSealedRow({
          reseal: Effect.all({
            tokenEnvelope: resealOptional(row.tokenEnvelope, (envelope) =>
              encryption.resealChatImportToken({ importId: row.importId, envelope }),
            ),
            botTokenEnvelope: resealOptional(row.botTokenEnvelope, (envelope) =>
              encryption.resealChatImportBotToken({ importId: row.importId, envelope }),
            ),
          }).pipe(Effect.map((patch) => changedColumns(patch))),
          write: (patch) =>
            db.chatImportPrivate.updateMany({
              where: {
                importId: row.importId,
                tokenEnvelope: row.tokenEnvelope,
                botTokenEnvelope: row.botTokenEnvelope,
              },
              data: {
                tokenEnvelope: Option.getOrUndefined(patch.tokenEnvelope),
                botTokenEnvelope: Option.getOrUndefined(patch.botTokenEnvelope),
              },
            }),
        }),
    });
  }),
} satisfies SealedTable;

export const SlackConnectBotTokens = {
  table: "ConnectChatInstallationSecret",
  key: AGENT_ENCRYPTION_KEY,
  global: false,
  count: Effect.fn("backfills.encryptionKeyRotation.slackConnectBotTokens.count")(function* (
    workspaces: BackfillWorkspaceFilter,
  ) {
    const db = yield* PrismaService;

    return yield* db.connectChatInstallationSecret.count({
      where: slackInstallationWhere(workspaces),
    });
  }),
  step: Effect.fn("backfills.encryptionKeyRotation.slackConnectBotTokens.step")(function* (
    page: SealedRowsPage,
  ) {
    const db = yield* PrismaService;
    const encryption = yield* AgentEnvironmentEncryption;

    const rows = yield* db.connectChatInstallationSecret.findMany({
      where: { ...slackInstallationWhere(page.workspaces), installationId: afterRow(page.after) },
      select: { installationId: true, tokenEnvelope: true },
      orderBy: { installationId: "asc" },
      take: SEALED_ROWS_PER_STEP,
    });

    return yield* rotateSealedRows({
      table: "ConnectChatInstallationSecret",
      rows,
      id: ({ installationId }) => installationId,
      rotate: (row) =>
        agentSealedRow({
          reseal: encryption.resealSlackConnectBotToken({
            installationId: row.installationId,
            envelope: row.tokenEnvelope,
          }),
          write: (tokenEnvelope) =>
            db.connectChatInstallationSecret.updateMany({
              where: { installationId: row.installationId, tokenEnvelope: row.tokenEnvelope },
              data: { tokenEnvelope },
            }),
        }),
    });
  }),
} satisfies SealedTable;

export const DiscordConnectWebhookTokens = {
  table: "ConnectChatPeerSecret",
  key: AGENT_ENCRYPTION_KEY,
  global: false,
  count: Effect.fn("backfills.encryptionKeyRotation.discordConnectWebhookTokens.count")(function* (
    workspaces: BackfillWorkspaceFilter,
  ) {
    const db = yield* PrismaService;

    return yield* db.connectChatPeerSecret.count({ where: discordPeerWhere(workspaces) });
  }),
  step: Effect.fn("backfills.encryptionKeyRotation.discordConnectWebhookTokens.step")(function* (
    page: SealedRowsPage,
  ) {
    const db = yield* PrismaService;
    const encryption = yield* AgentEnvironmentEncryption;

    const rows = yield* db.connectChatPeerSecret.findMany({
      where: { ...discordPeerWhere(page.workspaces), peerId: afterRow(page.after) },
      select: { peerId: true, webhookTokenEnvelope: true },
      orderBy: { peerId: "asc" },
      take: SEALED_ROWS_PER_STEP,
    });

    return yield* rotateSealedRows({
      table: "ConnectChatPeerSecret",
      rows,
      id: ({ peerId }) => peerId,
      rotate: (row) =>
        agentSealedRow({
          reseal: encryption.resealDiscordConnectWebhookToken({
            peerId: row.peerId,
            envelope: row.webhookTokenEnvelope,
          }),
          write: (webhookTokenEnvelope) =>
            db.connectChatPeerSecret.updateMany({
              where: { peerId: row.peerId, webhookTokenEnvelope: row.webhookTokenEnvelope },
              data: { webhookTokenEnvelope },
            }),
        }),
    });
  }),
} satisfies SealedTable;
