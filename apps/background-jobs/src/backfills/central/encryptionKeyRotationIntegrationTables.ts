import type { BackfillWorkspaceFilter, SealedRowsPage, SealedTable } from "./types";
import { PrismaService } from "@reintersect/database";
import { resealIntegrationSecrets } from "@reintersect/effect/services";
import { Effect } from "effect";
import {
  APP_ENCRYPTION_KEY,
  afterRow,
  appSealedRow,
  inWorkspaces,
  rotateSealedRows,
  SEALED_ROWS_PER_STEP,
} from "./encryptionKeyRotationRows";

const workspaceIntegrationWhere = (workspaces: BackfillWorkspaceFilter) =>
  inWorkspaces(workspaces, (organizationId) => ({ integration: { organizationId } }));

const memberIntegrationWhere = (workspaces: BackfillWorkspaceFilter) =>
  inWorkspaces(workspaces, (organizationId) => ({ connection: { member: { organizationId } } }));

export const WorkspaceGithubTokens = {
  table: "WorkspaceGithubIntegrationAuth",
  key: APP_ENCRYPTION_KEY,
  global: false,
  count: Effect.fn("backfills.encryptionKeyRotation.workspaceGithubTokens.count")(function* (
    workspaces: BackfillWorkspaceFilter,
  ) {
    const db = yield* PrismaService;

    return yield* db.workspaceGithubIntegrationAuth.count({
      where: workspaceIntegrationWhere(workspaces),
    });
  }),
  step: Effect.fn("backfills.encryptionKeyRotation.workspaceGithubTokens.step")(function* (
    page: SealedRowsPage,
  ) {
    const db = yield* PrismaService;

    const rows = yield* db.workspaceGithubIntegrationAuth.findMany({
      where: { ...workspaceIntegrationWhere(page.workspaces), id: afterRow(page.after) },
      select: { id: true, accessToken: true, integration: { select: { organizationId: true } } },
      orderBy: { id: "asc" },
      take: SEALED_ROWS_PER_STEP,
    });

    return yield* rotateSealedRows({
      table: "WorkspaceGithubIntegrationAuth",
      rows,
      id: ({ id }) => id,
      rotate: (row) =>
        appSealedRow({
          reseal: resealIntegrationSecrets(
            { tier: "workspace", ownerId: row.integration.organizationId, provider: "Github" },
            { accessToken: row.accessToken },
          ),
          write: (sealed) =>
            db.workspaceGithubIntegrationAuth.updateMany({
              where: { id: row.id, accessToken: row.accessToken },
              data: { accessToken: sealed.accessToken },
            }),
        }),
    });
  }),
} satisfies SealedTable;

export const WorkspaceLinearTokens = {
  table: "WorkspaceLinearIntegrationAuth",
  key: APP_ENCRYPTION_KEY,
  global: false,
  count: Effect.fn("backfills.encryptionKeyRotation.workspaceLinearTokens.count")(function* (
    workspaces: BackfillWorkspaceFilter,
  ) {
    const db = yield* PrismaService;

    return yield* db.workspaceLinearIntegrationAuth.count({
      where: workspaceIntegrationWhere(workspaces),
    });
  }),
  step: Effect.fn("backfills.encryptionKeyRotation.workspaceLinearTokens.step")(function* (
    page: SealedRowsPage,
  ) {
    const db = yield* PrismaService;

    const rows = yield* db.workspaceLinearIntegrationAuth.findMany({
      where: { ...workspaceIntegrationWhere(page.workspaces), id: afterRow(page.after) },
      select: {
        id: true,
        accessToken: true,
        refreshToken: true,
        integration: { select: { organizationId: true } },
      },
      orderBy: { id: "asc" },
      take: SEALED_ROWS_PER_STEP,
    });

    return yield* rotateSealedRows({
      table: "WorkspaceLinearIntegrationAuth",
      rows,
      id: ({ id }) => id,
      rotate: (row) =>
        appSealedRow({
          reseal: resealIntegrationSecrets(
            { tier: "workspace", ownerId: row.integration.organizationId, provider: "Linear" },
            { accessToken: row.accessToken, refreshToken: row.refreshToken },
          ),
          write: (sealed) =>
            db.workspaceLinearIntegrationAuth.updateMany({
              where: { id: row.id, accessToken: row.accessToken, refreshToken: row.refreshToken },
              data: { accessToken: sealed.accessToken, refreshToken: sealed.refreshToken },
            }),
        }),
    });
  }),
} satisfies SealedTable;

export const WorkspaceGranolaTokens = {
  table: "WorkspaceGranolaIntegrationAuth",
  key: APP_ENCRYPTION_KEY,
  global: false,
  count: Effect.fn("backfills.encryptionKeyRotation.workspaceGranolaTokens.count")(function* (
    workspaces: BackfillWorkspaceFilter,
  ) {
    const db = yield* PrismaService;

    return yield* db.workspaceGranolaIntegrationAuth.count({
      where: workspaceIntegrationWhere(workspaces),
    });
  }),
  step: Effect.fn("backfills.encryptionKeyRotation.workspaceGranolaTokens.step")(function* (
    page: SealedRowsPage,
  ) {
    const db = yield* PrismaService;

    const rows = yield* db.workspaceGranolaIntegrationAuth.findMany({
      where: { ...workspaceIntegrationWhere(page.workspaces), id: afterRow(page.after) },
      select: {
        id: true,
        accessToken: true,
        webhookSecret: true,
        integration: { select: { organizationId: true } },
      },
      orderBy: { id: "asc" },
      take: SEALED_ROWS_PER_STEP,
    });

    return yield* rotateSealedRows({
      table: "WorkspaceGranolaIntegrationAuth",
      rows,
      id: ({ id }) => id,
      rotate: (row) =>
        appSealedRow({
          reseal: resealIntegrationSecrets(
            { tier: "workspace", ownerId: row.integration.organizationId, provider: "Granola" },
            { accessToken: row.accessToken, webhookSecret: row.webhookSecret },
          ),
          write: (sealed) =>
            db.workspaceGranolaIntegrationAuth.updateMany({
              where: { id: row.id, accessToken: row.accessToken, webhookSecret: row.webhookSecret },
              data: { accessToken: sealed.accessToken, webhookSecret: sealed.webhookSecret },
            }),
        }),
    });
  }),
} satisfies SealedTable;

export const MemberGithubTokens = {
  table: "GithubIntegrationAuth",
  key: APP_ENCRYPTION_KEY,
  global: false,
  count: Effect.fn("backfills.encryptionKeyRotation.memberGithubTokens.count")(function* (
    workspaces: BackfillWorkspaceFilter,
  ) {
    const db = yield* PrismaService;

    return yield* db.githubIntegrationAuth.count({ where: memberIntegrationWhere(workspaces) });
  }),
  step: Effect.fn("backfills.encryptionKeyRotation.memberGithubTokens.step")(function* (
    page: SealedRowsPage,
  ) {
    const db = yield* PrismaService;

    const rows = yield* db.githubIntegrationAuth.findMany({
      where: { ...memberIntegrationWhere(page.workspaces), id: afterRow(page.after) },
      select: {
        id: true,
        accessToken: true,
        refreshToken: true,
        connection: { select: { memberId: true } },
      },
      orderBy: { id: "asc" },
      take: SEALED_ROWS_PER_STEP,
    });

    return yield* rotateSealedRows({
      table: "GithubIntegrationAuth",
      rows,
      id: ({ id }) => id,
      rotate: (row) =>
        appSealedRow({
          reseal: resealIntegrationSecrets(
            { tier: "member", ownerId: row.connection.memberId, provider: "Github" },
            { accessToken: row.accessToken, refreshToken: row.refreshToken },
          ),
          write: (sealed) =>
            db.githubIntegrationAuth.updateMany({
              where: { id: row.id, accessToken: row.accessToken, refreshToken: row.refreshToken },
              data: { accessToken: sealed.accessToken, refreshToken: sealed.refreshToken },
            }),
        }),
    });
  }),
} satisfies SealedTable;

export const MemberLinearTokens = {
  table: "LinearIntegrationAuth",
  key: APP_ENCRYPTION_KEY,
  global: false,
  count: Effect.fn("backfills.encryptionKeyRotation.memberLinearTokens.count")(function* (
    workspaces: BackfillWorkspaceFilter,
  ) {
    const db = yield* PrismaService;

    return yield* db.linearIntegrationAuth.count({ where: memberIntegrationWhere(workspaces) });
  }),
  step: Effect.fn("backfills.encryptionKeyRotation.memberLinearTokens.step")(function* (
    page: SealedRowsPage,
  ) {
    const db = yield* PrismaService;

    const rows = yield* db.linearIntegrationAuth.findMany({
      where: { ...memberIntegrationWhere(page.workspaces), id: afterRow(page.after) },
      select: {
        id: true,
        accessToken: true,
        refreshToken: true,
        connection: { select: { memberId: true } },
      },
      orderBy: { id: "asc" },
      take: SEALED_ROWS_PER_STEP,
    });

    return yield* rotateSealedRows({
      table: "LinearIntegrationAuth",
      rows,
      id: ({ id }) => id,
      rotate: (row) =>
        appSealedRow({
          reseal: resealIntegrationSecrets(
            { tier: "member", ownerId: row.connection.memberId, provider: "Linear" },
            { accessToken: row.accessToken, refreshToken: row.refreshToken },
          ),
          write: (sealed) =>
            db.linearIntegrationAuth.updateMany({
              where: { id: row.id, accessToken: row.accessToken, refreshToken: row.refreshToken },
              data: { accessToken: sealed.accessToken, refreshToken: sealed.refreshToken },
            }),
        }),
    });
  }),
} satisfies SealedTable;
